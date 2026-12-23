// The page inside a phone's sandboxed frame. It has no network, so the file
// arrives as messages and plays from memory.
export const playerPage = (kind: "video" | "audio", dark = false) =>
  `<style>body{margin:0;background:transparent}video,audio{color-scheme:${dark ? "dark" : "light"};display:block;width:100%;max-height:420px}video{background:#000;border-radius:8px}</style>
<${kind} controls playsinline preload="metadata"></${kind}>
<script>
const player=document.querySelector("${kind}"),parts=[];
player.onerror=()=>window.parent.postMessage("error","*");
addEventListener("message",({data})=>{
  if(!data)return;
  if(data.part){const text=atob(data.part),bytes=new Uint8Array(text.length);for(let i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i);parts.push(bytes)}
  if(data.type){player.src=URL.createObjectURL(new Blob(parts,{type:data.type}));parts.length=0}
});
window.parent.postMessage("ready","*");
</script>`;

export function base64(bytes: Uint8Array) {
  let text = "";
  for (let at = 0; at < bytes.length; at += 8192)
    text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return btoa(text);
}
