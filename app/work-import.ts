import {split,type Passage} from "./reviewer.ts";
import {readPdf} from "./pdf-reader.ts";

export async function importWork(files:File[]){
  const sources:Passage[]=[], skipped:string[]=[], seen=new Set<string>();
  let remaining=20_000_000;
  async function add(name:string,file:File){
    if(!/\.(py|jsx?|tsx?|java|c|cpp|cc|h|hpp|md|txt|pdf|ipynb)$/i.test(name) ||
      /(^|[\\/])(\.|node_modules[\\/]|__MACOSX[\\/]|venv[\\/])/.test(name)){
      skipped.push(name);return;
    }
    if(seen.has(name))throw Error("Duplicate file path. Use a ZIP with distinct paths.");
    seen.add(name);
    const before=sources.length;
    if(/\.pdf$/i.test(name)){
      const pdf=await readPdf(file);
      try{pdf.pages.forEach((page,i)=>{
        if(!page.trim())skipped.push(name+" empty page "+(i+1));
        sources.push(...split(name+" · p."+(i+1),page));
      })}finally{pdf.close()}
    }else{
      const text=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
      if(/\.ipynb$/i.test(name)){
        const notebook=JSON.parse(text);
        if(!Array.isArray(notebook.cells))throw Error("Invalid notebook.");
        notebook.cells.forEach((cell:{source:string|string[];cell_type:string},i:number)=>{
          const body=Array.isArray(cell.source)?cell.source.join(""):cell.source;
          if(typeof body!=="string")throw Error("Invalid cell.");
          sources.push(...split(name+" · cell "+(i+1)+" "+cell.cell_type,body));
        });
      }else sources.push(...split(name,text));
    }
    if(before===sources.length)skipped.push(name+" (no text)");
    if(sources.length>5000)throw Error("Too much extracted text. Select fewer files.");
  }
  if(files.length>100||files.reduce((n,f)=>n+f.size,0)>20_000_000)throw Error("Select up to 100 files and 20 MB.");
  for(const file of files){
    if(!/\.zip$/i.test(file.name)){remaining-=file.size;if(remaining<0)throw Error("Expanded selection exceeds 20 MB.");await add(file.name,file);continue}
    const {ZipReader,BlobReader}=await import("@zip.js/zip.js");
    const zip=new ZipReader(new BlobReader(file),{useWebWorkers:false});
    try{
      let count=0;
      for await(const entry of zip.getEntriesGenerator()){
        if(++count>300||entry.encrypted||entry.uncompressedSize>remaining)throw Error("ZIP too large or encrypted.");
        if(entry.directory)continue;
        const chunks:BlobPart[]=[];
        await entry.getData(new WritableStream<Uint8Array>({write(chunk){
          remaining-=chunk.length;if(remaining<0)throw Error("ZIP exceeds 20 MB.");
          chunks.push(new Uint8Array(chunk));
        }}),{checkSignature:true});
        await add(entry.filename,new File(chunks,entry.filename));
      }
    }finally{await zip.close()}
  }
  if(!sources.length)throw Error("No readable work. Choose source files, a notebook, text or a searchable PDF.");
  return {sources,skipped};
}
