// Small, pixel-aligned icons in the 16-color desktop style.
const fill=(c,d)=>'<path fill="'+c+'" d="'+d+'"/>'
const stroke=(c,d,w=1)=>'<path fill="none" stroke="'+c+'" stroke-width="'+w+'" d="'+d+'"/>'
const dark='#172338',white='#fff',steel='#798c9e',blue='#154dba',lemon='#ffdc52',green='#00843b',red='#d33912'
const frame=fill(dark,'M2 0h9l4 4v12H2z')+fill(white,'M3 1h7v4h4v10H3z')+fill('#93c5ed','M11 2l2 2h-2zM3 14h11v1H3z')
const tick=stroke('#006a29','M2 8l4 4 8-10',3)+stroke('#46d639','M2 7l4 4 7-9')
const plus=fill('#004520','M9 7h4v3h3v4h-3v2H9v-2H6v-4h3z')+fill('#37db43','M10 8h2v3h3v2h-3v3h-2v-3H7v-2h3z')
const board=fill(dark,'M0 2h16v12H0z')+fill('#00814b','M1 3h14v10H1z')+fill('#38c681','M1 3h14v1H1zM1 3h1v10H1z')+fill(lemon,'M2 5h3v2H2zM3 8h1v3H3zM6 12h8v1H6zM12 5h2v2h-2z')+fill('#c4dede','M5 6h7v1H5zM5 8h7v1H5zM5 10h7v1H5z')+fill('#152329','M6 5h5v6H6z')+fill('#627882','M6 5h4v1H6z')
const chip=fill(steel,'M0 3h16v2H0zM0 7h16v2H0zM0 11h16v2H0z')+fill('#22303d','M3 1h10v14H3z')+fill('#46546a','M4 2h8v11H4z')+fill('#abbac9','M4 2h1v10H4zM5 2h6v1H5z')+fill(white,'M6 4h2v2H6z')
const cube=fill('#113570','M8 0l8 4v8l-8 4-8-4V4z')+fill('#bceaff','M8 1l6 3-6 3-6-3z')+fill('#549fff','M1 5l6 3v6l-6-3z')+fill('#185cd8','M9 8l6-3v6l-6 3z')
const glass=fill(dark,'M3 0h6v1h2v2h1v6h-1v1l5 4-2 2-5-5H3v-1H1V9H0V3h1V1h2z')+fill('#a1e2ff','M3 1h6v1h1v1h1v5h-1v1H9v1H3V9H2V8H1V3h1V2h1z')+fill(white,'M3 2h5v1H3zM2 3h1v3H2z')+stroke('#60849d','M10 10l5 5')
const clip=fill('#602d10','M1 2h14v14H1z')+fill('#d99337','M2 3h12v12H2z')+fill(white,'M3 4h10v10H3z')+fill('#4c5b71','M4 1h2V0h4v1h2v4H4z')+fill('#b7c5d6','M5 2h6v2H5z')
const grid=fill('#324d77','M0 1h16v14H0z')+fill(white,'M1 2h14v12H1z')+fill('#4894e9','M1 2h14v3H1z')+fill('#6c8ca5','M1 5h14v1H1zM1 8h14v1H1zM1 11h14v1H1zM5 2h1v12H5zM10 2h1v12h-1z')
const folder=fill('#633e0b','M0 2h6l2 2h7v3h1v2l-2 6H0z')+fill('#ffa71c','M1 3h5l2 2h6v2H3l-2 6z')+fill('#ffed80','M1 4h5l1 1H1zM3 7h12l-2 7H1z')+fill('#ffc333','M4 9h11l-2 5H2z')
const disk=fill('#16294c','M1 0h12l2 2v14H1z')+fill('#365bab','M2 1h11l1 1v13H2z')+fill(white,'M4 8h8v7H4z')+fill('#cbd1db','M4 1h7v5H4z')+fill('#253144','M8 1h2v4H8z')+fill(steel,'M5 10h6v1H5zM5 12h6v1H5z')
const parts=fill('#754407','M0 5l8-4 8 4v7l-8 4-8-4z')+fill('#ffc448','M1 6l6 3v5l-6-3z')+fill('#de8225','M9 9l6-3v5l-6 3z')+fill('#ffea8a','M2 5l6-3 6 3-6 3z')+stroke('#944813','M5 3l7 4v3')
const arrow=fill('#00448e','M1 4l5-4v3h4l4 4v4l-4 3H7v-2h3l2-2V8l-2-2H6v3z')+fill('#478cec','M2 4h8l3 3-4-2H5v2z')
const icons={
 party:fill('#11162c','M0 1h16v14H0z')+fill('#18facd','M2 9h2v4H2zM6 6h2v7H6zM10 10h2v3h-2zM13 7h1v6h-1z')+fill('#fff247','M2 7h2v2H2zM6 4h2v2H6zM10 8h2v2h-2zM13 5h1v2h-1z')+fill('#ff4279','M6 2h2v2H6zM13 3h1v2h-1z')+stroke('#181630','M1 6.5h14m-14 2h14m-14 2h14'),
 music:fill('#45236f','M4 3l10-3v12h-2V4L6 6v7H4zM1 12h5v3H1zM9 10h5v3H9z')+fill('#bb42d9','M5 3l8-2v2L5 5zM2 12h3v2H2zM10 10h3v2h-3z'),
 burst:stroke('#b42f9a','M8 0v5M5 5L2 2m9 3l3-3M8 11v5M5 11l-4 4m10-4l4 4',2)+stroke('#0956c3','M0 8h5m6 0h5',2)+fill('#da6200','M6 6h4v4H6z')+fill(lemon,'M7 7h2v2H7z'),
 ray:fill('#112545','M1 9l5-5h4l4 4v4l-4 4H5l-4-4z')+fill('#0360b8','M2 9l4-4h4l3 3v4l-3 3H5l-3-3z')+fill('#51d6ff','M3 10l4-5h3l2 2-6 5H3z')+fill(white,'M4 8h3v2H4z')+fill('#99600a','M12 0l1 3 3 1-3 1-1 4-1-4-4-1 4-1z')+fill('#ffeb71','M12 1l1 2 2 1-2 1-1 2-1-2-2-1 2-1z'),
 board,chip,cube,grid,glass,folder,clip,parts,disk,
 redo:'<g transform="translate(16 0) scale(-1 1)">'+arrow+'</g>',undo:arrow,
 tasks:clip+'<g transform="translate(3 5) scale(.65)">'+tick+'</g>',
 task:clip+stroke(blue,'M4 7h7M4 9h4')+plus,add:chip+plus,
 sync:fill('#005329','M0 7V1l2 2 3-2h6l3 3v2h-2L9 4H6L5 5l2 2z')+fill('#12b949','M1 6V3l1 1 4-2h4l3 3-4-2H6L3 5l2 1z')+fill('#003c83','M16 9v6l-2-2-3 2H5l-3-3v-2h2l3 2h3l1-1-2-2z')+fill('#228cf9','M15 10v3l-1-1-4 2H6l-3-3 4 2h3l3-2-2-1z'),
 export:frame+fill('#318555','M4 5h5v1H4zM4 7h5v1H4zM4 9h4v1H4z')+fill('#074629','M9 7h4v4h3l-5 5-5-5h3z')+fill('#25be53','M10 8h2v4h2l-3 3-3-3h2z'),
 details:frame+fill(blue,'M4 4h5v2H4z')+stroke(steel,'M4 8h8M4 10h8M4 12h5'),
 log:frame+stroke(blue,'M4 4h4M4 6h5M4 8h4M4 10h3')+fill('#284680','M9 7h5l2 2v5l-2 2H9l-2-2V9z')+fill('#f4fcff','M10 8h3l2 2v3l-2 2h-3l-2-2v-3z')+stroke(dark,'M11 9v3h3'),
 cart:stroke('#26384c','M0 2h2l3 10h9M4 10h9l2-6H3',1.5)+fill('#ffc128','M4 5h10l-1 4H5z')+fill(dark,'M5 13h2v2H5zM12 13h2v2h-2z'),
 spin:stroke(blue,'M2 8V5l4-3h5l3 3v5l-3 3H6l-2-2',2)+fill(blue,'M0 5l6 2-5 4z')+fill('#2bbf34','M11 14l-6-5v7z'),
 expand:stroke(dark,'M1 6V1h5m4 0h5v5m0 4v5h-5m-4 0H1v-5',2)+fill('#4b89ce','M5 5h6v6H5z'),
 zoomIn:glass+stroke('#002b63','M3 6h6M6 3v6',1.5),zoomOut:glass+stroke('#002b63','M3 6h6',1.5),
 layers:fill('#253859','M0 11l8-4 8 4-8 5z')+fill('#18824a','M2 11l6 3 6-3-6-3z')+fill('#253859','M0 7l8-4 8 4-8 5z')+fill('#ffab18','M2 7l6 3 6-3-6-3z')+fill('#153d72','M0 4l8-4 8 4-8 5z')+fill('#7ebdf7','M2 4l6 3 6-3-6-3z'),
 pencil:fill(dark,'M1 15l1-5L12 0l4 4L6 14z')+fill(lemon,'M3 10l7-7 3 3-7 7-3 1z')+fill(red,'M11 2l1-1 3 3-1 1z')+stroke('#cc7e11','M5 12l7-7'),
 ok:tick,
 rocket:fill(red,'M1 8l3-3h4l3 3v4l-3 3-1-5z')+fill(dark,'M3 8L9 2l6-1-1 6-6 6z')+fill(white,'M5 8l5-5 4-1-1 4-5 5z')+fill(blue,'M9 5h2v2H9z')+fill('#ff781d','M3 10l3 3-6 3z')+fill(lemon,'M3 11l2 2-4 2z'),
 explore:fill(dark,'M2 1h12v2h2v10h-2v2H2v-2H0V3h2z')+fill('#48c9d3','M3 2h10v2h2v8h-2v2H3v-2H1V4h2z')+fill('#045071','M4 3h8v2h2v6h-2v2H4v-2H2V5h2z')+fill(white,'M3 13l3-7 4 4z')+fill('#ff5836','M6 6l7-3-3 7z')+fill(lemon,'M7 7h2v2H7z'),
 walk:fill(dark,'M7 0h4v4H7z')+stroke(blue,'M2 9l3-3 4-1 2 3h3M9 5l-2 5 3 2v4M7 9l-2 4-4 1',2),
 fly:fill(dark,'M0 2l5 2 3 3 3-3 5-2-2 5-4 2-2 4-2-4-4-2z')+fill('#008bd1','M1 3l5 3 2 3 2-3 5-3-2 3-4 2-1 3-1-3-4-2z'),
 resistor:stroke(steel,'M0 8h16',2)+fill('#77502e','M2 5h12v6H2z')+fill('#f8d89e','M3 6h10v4H3z')+fill(red,'M4 5h1v6H4zM8 5h1v6H8z')+fill('#2b1d15','M6 5h1v6H6zM11 5h1v6h-1z'),
 cap:fill('#242834','M3 1h10v11H3zM5 12h1v4H5zM10 12h1v4h-1z')+fill('#2372bf','M4 2h8v9H4z')+fill('#9cd8f8','M5 2h2v9H5zM4 2h8v2H4z'),
 plug:fill('#354254','M2 2h12v12H2z')+fill('#ffd463','M3 3h10v10H3z')+fill(dark,'M4 4h3v3H4zM9 4h3v3H9zM4 9h3v3H4zM9 9h3v3H9z'),
 close:stroke(dark,'M3 3l10 10M13 3L3 13',2),max:stroke(dark,'M2 3h12v10H2zM2 4h12',1.25),
 restore:stroke(dark,'M5 6V2h9v8h-3M2 6h9v8H2zM2 7h9M5 3h9',1.25),
}
export function icon(name,size=16){
 return '<svg class="ico" width="'+size+'" height="'+size+'" viewBox="0 0 16 16" aria-hidden="true" shape-rendering="crispEdges">'+(icons[name]||icons.chip)+'</svg>'
}

