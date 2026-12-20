// The sequencer runs in sixteenths. Each original chart has eight bars
// of chords and melody, plus its own bass and percussion parts.
export const trackSteps=32*16
export const defaultBpm=160
export const minBpm=80,maxBpm=240

// The two opening mixes use named pitches. Upper case starts at C5,
// lower case at C4. B is natural in A minor and flat in D minor.
const mirHook=['aEFEDECE','aEFEDEGE']
const ascent=['abCDEFED','Cba---..']
const climb=[...mirHook,...mirHook,...mirHook,...ascent]
const tower=[
  'a---b---','C---D---','E---F---','E---D---',
  'C---b---','a-------',...ascent
]
const signal=[
  'D-...EFE','D-...EFE','DEFEDEFE','DEFED-a-','C-------','........'
]
const reply=[
  'b-..FGFE','F-..FGFE','FGFEFGFE','FGFEF-E-','D-------','....C-..'
]
const interlude=['d---f-a-','d---a-C-','g---b-D-','F-E-D-..']
const descent=[0,0,0,0,4,4],rise=[3,3,3,3,5,5],turn=[0,0,3,5]

// Lead figures use scale degrees 0..9 on eighth notes, '-' ties the
// previous note, and '.' leaves space. Bass figures are chord-relative,
// on sixteenths. The last chart uses the original synth score.
export const tracks=[
  {
    title:'Euro-Mir',style:'Lift Off! synth mix',root:57,voice:'lift',
    chords:[0,5,3,6,0,5,3,6], // Am - F - Dm - G
    hooks:[...climb,...climb,...tower,...climb],
    kick:[0,4,8,12],snare:[4,12],hats:[2,6,10,14],bass:'..0...0...0...0.'
  },
  {
    title:'ResuRection',style:'PPK synth mix',root:62,voice:'signal',
    // Give the delayed notes two bars to decay before the answering figure.
    chords:[...descent,...rise,...turn,...turn,...descent,...rise],
    hooks:[...signal,...reply,...interlude,...interlude,...signal,...reply],
    kick:[0,4,8,12],snare:[4,12],hats:[2,6,10,14],bass:'.00..00..00..07.'
  },
  {
    title:'Mir Express',style:'Space rave',root:66,voice:'rave',
    chords:[0,5,2,6,0,3,5,4],
    hooks:['4.427-42','5-52.042','6.624-32','1-3-6.31','4.427-89','7.535-32','5-427.45','4---1.34'],
    answer:['7-4.2498','7-5.2-05','6-429-84','8.616-31','7.424.72','3-575-32','0.257-95','8-4-1.34'],
    bridge:['4---..24','5---..25','6---..46','8---6---','7-4.7-4.','5-3.5-3.','5.457.45','4444.1..'],
    kick:[0,4,8,12],snare:[4,12],hats:[2,6,7,10,14],bass:'..0..70...0..74.'
  },
  {
    title:'Night Signal',style:'Dream trance',root:62,voice:'orbit',
    chords:[0,5,3,6,0,5,2,4],
    hooks:['4--7---9','8-7---5-','3---.235','6----.31','2--4-7-8','9---7-5-','4--2--01','4----.31'],
    answer:['7----.47','9--8--75','7---5-3-','1----.16','4--7---4','5---2-05','6--9--87','8-----4-'],
    bridge:['4-------','5----.42','3-----5-','6-------','7-----.4','5--7--9-','9-8-7-6-','8----...'],
    kick:[0,4,8,12],snare:[4,12],hats:[2,6,10,14],bass:'.070.040.070.040'
  },
  {
    title:'Afterburner',style:'Eurodance',root:62,voice:'saw',comp:'offbeat',
    chords:[0,5,2,6,0,5,3,4],
    hooks:['4-4.7543','2-0-2.34','5.5.9875','4-3-1-..','4-4.7543','2-0-5.67','8-7.6543','4-.14-6-'],
    kick:[0,4,8,12],snare:[4,12],hats:[2,6,10,14],bass:'..0...0...7...0.'
  },
  {
    title:'Copper Rush',style:'Drum & bass',root:65,voice:'bell',comp:'pad',
    chords:[0,0,5,5,3,3,6,4],
    hooks:['7--.4.3.','..201-..','5-.2743.','2--...1.','3-5.7--.','8.7-5.3.','1-3-6..4','4---.612'],
    kick:[0,10],snare:[4,12],hats:[0,2,3,6,8,10,11,14],bass:'0...0..7..0..4.0',drive:true
  },
  {
    title:'Pixel Overdrive',style:'Arcade',root:60,major:true,voice:'square',comp:'arp',
    chords:[0,4,5,3,0,2,3,4],
    hooks:['0247.742','1641.64.','2057.905','531.35-4','027.9874','624.62.4','35795753','4614.67-'],
    kick:[0,4,8,11,14],snare:[4,12],hats:[2,6,7,10,14,15],bass:'0.7.4.7.0.7.4.2.'
  },
  {
    title:'Ground Loop',style:'Acid techno',root:64,voice:'acid',comp:'echo',
    chords:[0,0,0,6,0,0,2,1],
    hooks:['0.74.073','0.74.0.4','0.74.073','1.63.14.','7.04.073','7.04.0.4','2.96.252','1.85.13.'],
    kick:[0,4,8,12],snare:[4,12],hats:[2,6,9,10,14],bass:'.00.7.0..074.0.7',drive:true
  },
  {
    title:'Orbit Breaker',style:'Half-time bass',root:59,voice:'brass',comp:'stabs',
    chords:[0,2,5,3,0,2,6,4],
    hooks:['7-..74..','2--..46.','5-..52..','3--.351.','7.74..7.','9--.642.','6.61..3.','4--..12.'],
    kick:[0,3,6,11,14],snare:[8],hats:[2,4,6,7,10,12,14,15],bass:'0..7..0....4..7.',drive:true
  },
  {
    title:'Solar Disco',style:'Future funk',root:62,major:true,voice:'pluck',comp:'funk',
    chords:[1,4,0,5,1,4,2,5],
    hooks:['.35.8-53','.46.8-64','2.47.94.','5-270-..','.35.835.','6.48.64.','9-6462.4','5-790-..'],
    kick:[0,4,8,12],snare:[4,12],hats:[2,5,6,10,13,14],bass:'0..4..7.0.2..4.7',swing:.14
  },
  {
    title:'PLL Lock',style:'Psytrance',root:61,voice:'glass',comp:'arp',
    chords:[0,0,5,6,0,3,5,4],
    hooks:['7-4.7-4.','0.4.3..2','5-2.5-2.','6.31.36.','7-4.9-4.','8.5.3..5','7.52.57.','6--.4-..'],
    kick:[0,4,8,12],snare:[4,12],hats:[2,6,10,14],bass:'.000.000.007.040'
  },
  {
    title:'Off Grid',style:'Garage',root:63,voice:'organ',comp:'funk',
    chords:[0,3,5,6,0,3,1,4],
    hooks:['.42.0.4-','5..3.750','2-.5.75.','6.31..3-','.42.0.74','5..3.758','8-..315.','4..6.41.'],
    kick:[0,7,10],snare:[4,12],hats:[2,5,6,10,13,14],bass:'0..4...70.0..4..',swing:.24
  },
  {
    title:'Redline',style:'Hard dance',root:60,voice:'stack',comp:'offbeat',
    chords:[0,6,5,4,0,2,3,5],
    hooks:['0-247--4','6--.3134','5-257--5','4--.1-64','7-9-74.3','2-4-62.4','3-5-78.5','7---5-2-'],
    kick:[0,4,8,12],snare:[4,12],hats:[2,6,10,14],bass:'..0...0...0..74.',drive:true
  },
  {title:'First Light',style:'Original synthwave',original:true}
]

export function pitch(song,degree){
  const notes=song.major?[0,2,4,5,7,9,11]:[0,2,3,5,7,8,10]
  return song.root+12*Math.floor(degree/7)+notes[(degree%7+7)%7]
}

export function createPlaylist(random=Math.random){
  let index=0,cycle=0,order='all',bag=[]
  const history=[],count=tracks.length
  function ahead(manual=false){
    if(order==='one'&&!manual)return index
    if(order!=='shuffle')return (index+1)%count
    if(!bag.length){
      bag=tracks.map((_,i)=>i).filter(i=>i!==index)
      for(let i=bag.length-1;i>0;i--){
        const j=Math.floor(random()*(i+1))
        ;[bag[i],bag[j]]=[bag[j],bag[i]]
      }
    }
    return bag[bag.length-1]
  }
  function choose(n){
    if(n!==index){
      history.push(index)
      if(history.length>100)history.shift()
    }
    index=n
    bag=bag.filter(i=>i!==index)
  }
  return {
    get index(){return index},
    set order(value){order=value;bag=[]},
    select(n){choose(n);cycle=0},
    next(){choose(ahead(true));cycle=0},
    previous(){index=history.pop()??(index+count-1)%count;bag=[];cycle=0},
    rewind(){cycle=0},
    sync(step){
      while(step>=(cycle+1)*trackSteps){choose(ahead());cycle++}
    },
    // Peek into the next track for sample-accurate scheduling, without
    // changing the displayed title until the downbeat has actually arrived.
    at(step){return tracks[step>=(cycle+1)*trackSteps?ahead():index]}
  }
}

