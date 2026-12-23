type Page = {
  getTextContent(): Promise<{items: {str?: string; hasEOL?: boolean}[]}>;
  getViewport(options: {scale: number}): {width: number; height: number};
  render(options: {canvas: HTMLCanvasElement; viewport: object}): {promise: Promise<void>};
};
export type Source = { filename: string; pages: string[]; page: (n: number) => Promise<Page>; close: () => void };

export async function readPdf(file: File): Promise<Source> {
  // Apache-2.0 pdfjs-dist 5.6.205, served from this origin alongside its worker.
  const path = "/pdfjs/pdf.min.mjs";
  const pdf = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ path);
  pdf.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const task = pdf.getDocument({data: await file.arrayBuffer(), isEvalSupported: false});
  const close = () => { void task.destroy(); };
  try {
    const doc = await task.promise;
    const page = (n: number): Promise<Page> => doc.getPage(n);
    const pages: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const content = await (await page(n)).getTextContent();
      pages.push(content.items.map(item => item.str === undefined ? "" :
        item.str + (item.hasEOL ? "\n" : " ")).join("").trim());
    }
    return {filename: file.name, pages, page, close};
  } catch (error) {
    close();
    throw error;
  }
}
