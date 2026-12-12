const fleet=[4,3,3,2,2,2,1,1,1,1]
const other=role=>role==='host'?'guest':'host'
const row=index=>Math.floor(index/10),col=index=>index%10
const inside=(r,c)=>r>=0&&r<10&&c>=0&&c<10

function canPlace(board,cells){
  return cells.every(index=>{
    if(board[index])return false
    const r=row(index),c=col(index)
    for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++)if(inside(r+dr,c+dc)&&board[(r+dr)*10+c+dc])return false
    return true
  })
}
function placeFleet(random=Math.random){
  for(let restart=0;restart<100;restart++){
    const board=Array(100).fill(0),ships=[];let failed=false
    for(const size of fleet){
      let placed=false
      for(let attempt=0;attempt<500&&!placed;attempt++){
        const vertical=random()<.5,r=Math.floor(random()*(vertical?11-size:10)),c=Math.floor(random()*(vertical?10:11-size))
        const cells=Array.from({length:size},(_,i)=>(r+(vertical?i:0))*10+c+(vertical?0:i))
        if(canPlace(board,cells)){cells.forEach(index=>board[index]=1);ships.push(cells);placed=true}
      }
      if(!placed){failed=true;break}
    }
    if(!failed)return{board,ships}
  }
  throw new Error('Не удалось расставить флот')
}

export function createSeaBattleGame(random=Math.random){
  return {players:{host:{...placeFleet(random),ready:false},guest:{...placeFleet(random),ready:false}},phase:'placement',turn:'host',status:'Расставьте флот и подтвердите готовность',history:[],finished:false,winner:null}
}
const clone=game=>({...game,players:{host:{...game.players.host,board:[...game.players.host.board],ships:game.players.host.ships.map(s=>[...s])},guest:{...game.players.guest,board:[...game.players.guest.board],ships:game.players.guest.ships.map(s=>[...s])}},history:[...game.history]})

export function rerollSeaBattleFleet(game,role,random=Math.random){
  if(game.finished||game.phase!=='placement'||game.players[role].ready)return null
  const next=clone(game);next.players[role]={...placeFleet(random),ready:false};return next
}
export function readySeaBattleFleet(game,role){
  if(game.finished||game.phase!=='placement'||game.players[role].ready)return null
  const next=clone(game);next.players[role].ready=true
  if(next.players.host.ready&&next.players.guest.ready){next.phase='battle';next.status='Ход ведущего'}else next.status='Ждём готовности второго игрока'
  return next
}
export function fireSeaBattle(game,role,cell){
  if(game.finished||game.phase!=='battle'||game.turn!==role||!Number.isInteger(cell)||cell<0||cell>99)return null
  const target=other(role),current=game.players[target].board[cell]
  if(current===2||current===3)return null
  const next=clone(game),board=next.players[target].board,hit=current===1
  board[cell]=hit?3:2
  const ship=next.players[target].ships.find(cells=>cells.includes(cell)),sunk=hit&&ship.every(index=>board[index]===3)
  next.history.push({role,cell,result:sunk?'sunk':hit?'hit':'miss'})
  if(!board.includes(1)){next.finished=true;next.winner=role;next.status=`Победил ${role==='host'?'ведущий':'друг'}!`;return next}
  if(hit){next.status=sunk?'Корабль потоплен — стреляйте ещё':'Попадание — стреляйте ещё'}
  else{next.turn=target;next.status=`Ход ${target==='host'?'ведущего':'друга'}`}
  return next
}

export function seaBattleSnapshot(game,role){
  const foe=other(role),mask=game.players[foe].board.map(cell=>cell===2||cell===3?cell:0)
  return {...game,players:undefined,ownBoard:[...game.players[role].board],enemyBoard:mask,ownReady:game.players[role].ready,enemyReady:game.players[foe].ready,ships:undefined}
}
