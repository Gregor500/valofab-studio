import {readFile,readdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import prettier from 'prettier';
import {parsers} from 'prettier/plugins/babel';

// Normal indentation and one statement per line. Related short scalar bindings may
// share their declaration line; multiline values and all control-flow blocks keep
// the standard formatter layout. No names, expressions or source comments change.
const options=JSON.parse(await readFile('.prettierrc.json'));
async function scan(directory){
 const files=[];
 for(const entry of await readdir(directory,{withFileTypes:true})){
  const file=path.join(directory,entry.name);
  if(entry.isDirectory()&&entry.name!=='vendor')files.push(...await scan(file));
  else if(/\.jsx?$/.test(file))files.push(file);
 }
 return files;
}
const semantic=value=>JSON.stringify(value,(key,v)=>['start','end','range','loc','extra','comments','leadingComments','trailingComments','innerComments','tokens'].includes(key)||key.startsWith('__')?undefined:typeof v==='bigint'?v.toString()+'n':v);
export function bindRelatedScalars(source){
 const ast=parsers.babel.parse(source),edits=[];
 function walk(node){
  if(!node||typeof node!=='object')return;
  if(node.type==='VariableDeclaration'&&node.declarations.length>1){
   const declarations=node.declarations.map(d=>source.slice(d.start,d.end));
   if(declarations.every(d=>!d.includes('\n'))){
    const prefix=source.slice(source.lastIndexOf('\n',node.start-1)+1,node.start);
    const text=node.kind+' '+declarations.join(', ')+(source[node.end-1]===';'?';':'');
    if(prefix.length+text.length<=options.printWidth)edits.push([node.start,node.end,text]);
   }
  }
  for(const key in node)if(!['comments','tokens','loc','extra'].includes(key)){
   if(Array.isArray(node[key]))node[key].forEach(walk);
   else if(node[key]?.type)walk(node[key]);
  }
 }
 walk(ast);
 let result=source;
 for(const [start,end,text] of edits.sort((a,b)=>b[0]-a[0]))result=result.slice(0,start)+text+result.slice(end);
 if(semantic(ast)!==semantic(parsers.babel.parse(result)))throw Error('Formatting changed the program AST');
 return result;
}
const files=process.argv.slice(2).length?process.argv.slice(2):await scan('src');
for(const file of files){
 const standard=await prettier.format(await readFile(file,'utf8'),{...options,filepath:file});
 await writeFile(file,bindRelatedScalars(standard));
}
console.log(`Formatted ${files.length} source files without changing program structure.`);
