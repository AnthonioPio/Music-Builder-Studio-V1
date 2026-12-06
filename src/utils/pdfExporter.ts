import { jsPDF } from 'jspdf';

interface SystemBand {
  topPx: number;
  bottomPx: number;
}

function cloneCleanSvg(svgEl: SVGSVGElement): {
  serialized: string;
  width: number;
  height: number;
  bgColor: string;
  systems: Array<{ top: number; bottom: number }>;
} {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

  // Remove ephemeral cursor / hover preview nodes before exporting
  const ignored = clone.querySelectorAll('[data-export-ignore="true"]');
  ignored.forEach((node) => node.remove());

  const width = Number(svgEl.getAttribute('width')) || svgEl.viewBox.baseVal.width || 960;
  const height = Number(svgEl.getAttribute('height')) || svgEl.viewBox.baseVal.height || 600;
  const bgColor = svgEl.style.backgroundColor || '#FAF8F4';

  const systems = Array.from(svgEl.querySelectorAll<SVGGElement>('[data-sheet-system="true"]'))
    .map((el) => ({
      top: Number(el.dataset.systemTop ?? 0),
      bottom: Number(el.dataset.systemBottom ?? height),
    }))
    .filter((s) => Number.isFinite(s.top) && Number.isFinite(s.bottom) && s.bottom > s.top)
    .sort((a, b) => a.top - b.top);

  const serializer = new XMLSerializer();
  return {
    serialized: serializer.serializeToString(clone),
    width,
    height,
    bgColor,
    systems,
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

function computePageSlices(
  totalHeightPx: number,
  maxSlicePx: number,
  systemBands: SystemBand[],
): Array<{ startPx: number; endPx: number }> {
  if (systemBands.length === 0) {
    const fallbackSlices: Array<{ startPx: number; endPx: number }> = [];
    let offset = 0;
    while (offset < totalHeightPx) {
      const end = Math.min(totalHeightPx, offset + maxSlicePx);
      fallbackSlices.push({ startPx: offset, endPx: end });
      offset = end;
    }
    return fallbackSlices;
  }

  const slices: Array<{ startPx: number; endPx: number }> = [];
  let sliceStartPx = 0;
  let sysIdx = 0;

  while (sysIdx < systemBands.length) {
    let lastFitIdx = sysIdx - 1;
    for (let i = sysIdx; i < systemBands.length; i++) {
      if (systemBands[i].bottomPx - sliceStartPx <= maxSlicePx) {
        lastFitIdx = i;
      } else {
        break;
      }
    }

    if (lastFitIdx < sysIdx) {
      // If a single row + top header exceeds one A4 page height, move that row onto its own page cleanly
      if (sliceStartPx < systemBands[sysIdx].topPx - 4 && sysIdx === 0) {
        const headerSliceEnd = Math.max(1, Math.min(totalHeightPx, systemBands[0].topPx));
        slices.push({ startPx: sliceStartPx, endPx: headerSliceEnd });
        sliceStartPx = headerSliceEnd;
        continue;
      }

      const singleEnd = Math.min(totalHeightPx, sliceStartPx + maxSlicePx);
      slices.push({ startPx: sliceStartPx, endPx: singleEnd });
      sliceStartPx = singleEnd;
      sysIdx += 1;
      continue;
    }

    const hasMore = lastFitIdx + 1 < systemBands.length;
    const sliceEndPx = hasMore
      ? Math.max(
          systemBands[lastFitIdx].bottomPx,
          Math.floor((systemBands[lastFitIdx].bottomPx + systemBands[lastFitIdx + 1].topPx) / 2),
        )
      : totalHeightPx;

    slices.push({ startPx: sliceStartPx, endPx: Math.min(totalHeightPx, sliceEndPx) });
    sliceStartPx = sliceEndPx;
    sysIdx = lastFitIdx + 1;
  }

  return slices;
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

  const pageWidth = pdf.internal.pageSize.getWidth(); // 595.28pt (A4 width)
  const pageHeight = pdf.internal.pageSize.getHeight(); // 841.89pt (A4 height)
  const margin = 20;
  const printableW = pageWidth - margin * 2;
  const printableH = pageHeight - margin * 2;

  let isFirstPage = true;

  for (const svgEl of svgElements) {
    const { serialized, width, height, bgColor, systems } = cloneCleanSvg(svgEl);
    const scale = Math.min(2.5, 12000 / Math.max(1, height));
    const fullCanvas = await renderSvgToCanvas(serialized, width, height, bgColor, scale);

    const ptPerCanvasPx = printableW / fullCanvas.width;
    const maxSliceCanvasPx = Math.max(64, Math.floor(printableH / ptPerCanvasPx));

    const systemBands: SystemBand[] = systems.map((s) => ({
      topPx: Math.max(0, Math.floor(s.top * scale)),
      bottomPx: Math.min(fullCanvas.height, Math.ceil(s.bottom * scale)),
    }));

    const slices = computePageSlices(fullCanvas.height, maxSliceCanvasPx, systemBands);

    for (const slice of slices) {
      const sliceH = Math.max(1, slice.endPx - slice.startPx);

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
          slice.startPx,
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
    }
  }

  pdf.save(fileName);
}
