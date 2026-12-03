import { jsPDF } from 'jspdf';

function cloneCleanSvg(svgEl: SVGSVGElement): {
  serialized: string;
  width: number;
  height: number;
  bgColor: string;
} {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

  // Remove ephemeral cursor / hover preview nodes before exporting
  const ignored = clone.querySelectorAll('[data-export-ignore="true"]');
  ignored.forEach((node) => node.remove());

  const width = Number(svgEl.getAttribute('width')) || svgEl.viewBox.baseVal.width || 960;
  const height = Number(svgEl.getAttribute('height')) || svgEl.viewBox.baseVal.height || 600;
  const bgColor = svgEl.style.backgroundColor || '#FAF8F4';

  const serializer = new XMLSerializer();
  return {
    serialized: serializer.serializeToString(clone),
    width,
    height,
    bgColor,
  };
}

function renderSvgToCanvas(
  serializedSvg: string,
  width: number,
  height: number,
  bgColor: string,
  scale = 2.5,
): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const svgBlob = new Blob([serializedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(width * scale);
        canvas.height = Math.ceil(height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Could not initialize canvas for PDF rendering.'));
          return;
        }
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to rasterize score SVG for PDF export.'));
    };

    img.src = url;
  });
}

export async function exportSvgSheetsToPdf(
  svgElements: SVGSVGElement[],
  fileName: string,
): Promise<void> {
  if (svgElements.length === 0) return;

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
  });

  const pageWidth = pdf.internal.pageSize.getWidth(); // 595.28pt
  const pageHeight = pdf.internal.pageSize.getHeight(); // 841.89pt
  const margin = 20;
  const printableW = pageWidth - margin * 2;
  const printableH = pageHeight - margin * 2;

  let isFirstPage = true;

  for (const svgEl of svgElements) {
    const { serialized, width, height, bgColor } = cloneCleanSvg(svgEl);
    const scale = 2.5;
    const fullCanvas = await renderSvgToCanvas(serialized, width, height, bgColor, scale);

    // Compute how tall the sheet is when scaled to fit printableW
    const ptPerCanvasPx = printableW / fullCanvas.width;
    const maxSliceCanvasPx = Math.floor(printableH / ptPerCanvasPx);

    let offsetY = 0;
    while (offsetY < fullCanvas.height) {
      const sliceH = Math.min(maxSliceCanvasPx, fullCanvas.height - offsetY);

      if (!isFirstPage) {
        pdf.addPage('a4', 'portrait');
      }
      isFirstPage = false;

      // Paint page background to match sheet theme (Paper or Dark)
      pdf.setFillColor(bgColor);
      pdf.rect(0, 0, pageWidth, pageHeight, 'F');

      const sliceCanvas = document.createElement('canvas');
      sliceCanvas.width = fullCanvas.width;
      sliceCanvas.height = sliceH;
      const sliceCtx = sliceCanvas.getContext('2d');
      if (sliceCtx) {
        sliceCtx.fillStyle = bgColor;
        sliceCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        sliceCtx.drawImage(
          fullCanvas,
          0,
          offsetY,
          fullCanvas.width,
          sliceH,
          0,
          0,
          fullCanvas.width,
          sliceH,
        );
        const imgData = sliceCanvas.toDataURL('image/png');
        const drawH = sliceH * ptPerCanvasPx;
        pdf.addImage(imgData, 'PNG', margin, margin, printableW, drawH, undefined, 'FAST');
      }

      offsetY += sliceH;
    }
  }

  pdf.save(fileName);
}
