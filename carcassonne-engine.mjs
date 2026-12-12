const other=role=>role==='host'?'guest':'host'
const templates=[
  {name:'Прямая дорога',edges:['field','road','field','road'],center:'road'},
  {name:'Поворот дороги',edges:['road','road','field','field'],center:'road'},
  {name:'Перекрёсток',edges:['road','road','road','field'],center:'road'},
  {name:'Городская стена',edges:['city','field','field','field'],center:'city'},
  {name:'Город с дорогой',edges:['city','field','road','field'],center:'city'},
  {name:'Городской угол',edges:['city','city','field','field'],center:'city'},
  {name:'Большой город',edges:['city','city','field','city'],center:'city'},
  {name:'Монастырь',edges:['field','field','field','field'],center:'monastery'},
  {name:'Поля',edges:['field','field','field','field'],center:'field'},
]
const rotated=(edges,rotation)=>edges.map((_,index)=>edges[(index-rotation+4)%4])
const key=(x,y)=>`${x},${y}`
const opposite=[2,3,0,1],steps=[[0,-1],[1,0],[0,1],[-1,0]]

function makeDeck(random=Math.random){
  const deck=[];let id=0
  for(let copy=0;copy<5;copy++)for(const tile of templates)deck.push({...tile,edges:[...tile.edges],id:id++})
  for(let i=deck.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]]}
  return deck
}
const clone=game=>({...game,deck:[...game.deck],board:game.board.map(item=>({...item,tile:{...item.tile,edges:[...item.tile.edges]}})),scores:{...game.scores},history:[...game.history],currentTile:game.currentTile?{...game.currentTile,edges:[...game.currentTile.edges]}:null})

export function createCarcassonneGame(random=Math.random){
  const deck=makeDeck(random),start={...templates[2],edges:[...templates[2].edges],id:'start'}
  return {board:[{x:4,y:4,tile:start,rotation:0,role:null}],deck,currentTile:deck.pop(),rotation:0,turn:'host',scores:{host:0,guest:0},history:[],status:'Ход ведущего',finished:false,winner:null}
}

export function carcassonneLegalPlacements(game,rotation=game.rotation){
  if(game.finished||!game.currentTile)return[]
  const occupied=new Map(game.board.map(item=>[key(item.x,item.y),item])),edges=rotated(game.currentTile.edges,rotation),result=[]
  for(let y=0;y<9;y++)for(let x=0;x<9;x++){
    if(occupied.has(key(x,y)))continue
    let adjacent=false,valid=true
    for(let side=0;side<4;side++){
      const [dx,dy]=steps[side],neighbor=occupied.get(key(x+dx,y+dy))
      if(!neighbor)continue
      adjacent=true
      const neighborEdges=rotated(neighbor.tile.edges,neighbor.rotation)
      if(edges[side]!==neighborEdges[opposite[side]]){valid=false;break}
    }
    if(adjacent&&valid)result.push({x,y})
  }
  return result
}

export function rotateCarcassonneTile(game,role){
  if(game.finished||game.turn!==role)return null
  const next=clone(game);next.rotation=(next.rotation+1)%4;return next
}
function tileScore(tile){return tile.edges.filter(edge=>edge==='city').length*2+tile.edges.filter(edge=>edge==='road').length+(tile.center==='monastery'?4:0)}

export function placeCarcassonneTile(game,role,x,y){
  if(game.finished||game.turn!==role||!carcassonneLegalPlacements(game).some(item=>item.x===x&&item.y===y))return null
  const next=clone(game),tile=next.currentTile
  next.board.push({x,y,tile,rotation:next.rotation,role});const points=tileScore({ ...tile, edges:rotated(tile.edges,next.rotation) });next.scores[role]+=points
  next.history.push({role,x,y,tile:tile.name,points});next.currentTile=next.deck.pop()||null;next.rotation=0;next.turn=other(role)
  while(next.currentTile && ![0,1,2,3].some(rotation=>carcassonneLegalPlacements(next,rotation).length)) next.currentTile=next.deck.pop()||null
  if(!next.currentTile){next.finished=true;next.winner=next.scores.host===next.scores.guest?'draw':next.scores.host>next.scores.guest?'host':'guest';next.status=next.winner==='draw'?'Ничья.':`Победил ${next.winner==='host'?'ведущий':'друг'}!`}
  else next.status=`Ход ${next.turn==='host'?'ведущего':'друга'}`
  return next
}
