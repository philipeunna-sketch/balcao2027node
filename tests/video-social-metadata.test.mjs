import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import ts from 'typescript';
const root=new URL('../',import.meta.url);
const source=fs.readFileSync(new URL('app/anuncio/[slug]/page.tsx',root),'utf8');
const imageFunction=source.slice(source.indexOf('function socialImage('),source.indexOf('const resolveListing'));
const metadataFunction=source.slice(source.indexOf('export async function generateMetadata'),source.indexOf('export default async function'));
const prelude=`import {videoSocialCovers} from ${JSON.stringify(new URL('lib/video-social-covers.ts',root).href)};
import {isUsableListingImage,listingCoverImage} from ${JSON.stringify(new URL('lib/listing-images.ts',root).href)};
import {plainListingDescription} from ${JSON.stringify(new URL('lib/listing-description.ts',root).href)};
import {listingPath} from ${JSON.stringify(new URL('lib/listing-url.ts',root).href)};
const SITE_URL='https://jornalbalcao.com.br';const resolveListing=async()=>globalThis.__socialVideo;
`;
const js=ts.transpileModule(prelude+imageFunction+metadataFunction,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {generateMetadata}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const {videoSocialCovers}=await import(new URL('lib/video-social-covers.ts',root));
test('all prepared video covers are JPEG files and share the correct title and canonical',async()=>{
 assert.ok(Object.keys(videoSocialCovers).length>=8);
 for(const [original,path]of Object.entries(videoSocialCovers)){
  const bytes=fs.readFileSync(new URL('public'+path,root));assert.equal(bytes[0],255);assert.equal(bytes[1],216);
  globalThis.__socialVideo={videoItem:{title:'Título do vídeo',description:'Descrição real',image:original}};
  const meta=await generateMetadata({params:Promise.resolve({slug:'titulo-do-video'})});
  assert.equal(meta.openGraph.title,'Título do vídeo');assert.equal(meta.openGraph.url,'https://jornalbalcao.com.br/anuncio/titulo-do-video');
  assert.equal(meta.alternates.canonical,meta.openGraph.url);assert.equal(meta.openGraph.images[0].url,'https://jornalbalcao.com.br'+path);
  assert.equal(meta.openGraph.images[0].type,'image/jpeg');assert.equal(meta.twitter.images[0],meta.openGraph.images[0].url);
 }
});
test('new uploaded JPEG covers are shared directly without an external converter',async()=>{
 globalThis.__socialVideo={item:{title:'Novo vídeo',description:'<p>Minha descrição</p>',coverImage:'/api/media/video-abc.jpg',images:[]}};
 const meta=await generateMetadata({params:Promise.resolve({slug:'novo-video'})});
 assert.equal(meta.openGraph.images[0].url,'https://jornalbalcao.com.br/api/media/video-abc.jpg');assert.equal(meta.description,'Minha descrição');
 delete globalThis.__socialVideo;
});
