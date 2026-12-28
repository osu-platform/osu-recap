// Public data only. Call before the share gesture to preserve user activation.
export async function makeCard(values: { label: string; number: number }[], day: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  if (!ctx || !values.length || values.length > 3) throw Error('card');
  ctx.fillStyle = '#102957';
  ctx.fillRect(0, 0, 1080, 1920);
  ctx.fillStyle = '#a7ecff';
  ctx.font = 'bold 54px system-ui';
  ctx.fillText('ОГУ   ✦   2026', 96, 176);
  ctx.font = '108px Georgia';
  ctx.fillStyle = '#fff6dd';
  ctx.fillText('Твой год в ОГУ', 96, 330);
  values.forEach((v, i) => {
    ctx.font = 'bold 158px system-ui';
    ctx.fillStyle = '#ffda8b';
    ctx.fillText(v.number.toLocaleString('ru'), 96, 660 + i * 390, 880);
    ctx.font = '56px system-ui';
    ctx.fillStyle = '#b9ccf9';
    ctx.fillText(v.label, 96, 752 + i * 390, 880);
  });
  ctx.font = '40px system-ui';
  ctx.fillText('Мои итоги  •  ' + day.split('-').reverse().join('.'), 96, 1770);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
  if (!blob) throw Error('png');
  return new File([blob], 'ogu-2026.png', { type: 'image/png' });
}
