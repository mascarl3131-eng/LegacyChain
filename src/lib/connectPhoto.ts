// JPEG re-encoding removes metadata (including EXIF location) on the device.
export async function prepareConnectPhoto(file:File):Promise<string>{
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024)throw new Error('invalid');
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();
    img.src=url;
    await img.decode();
    if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>40_000_000)throw new Error('invalid');
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,1000/Math.max(img.naturalWidth,img.naturalHeight));
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('invalid');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    for(const quality of [.85,.7,.55,.4,.25]){
      const data=canvas.toDataURL('image/jpeg',quality).split(',')[1];
      if(data?.startsWith('/9j/')&&data.length<=349500)return data;
    }
    throw new Error('invalid');
  }finally{URL.revokeObjectURL(url);}
}
