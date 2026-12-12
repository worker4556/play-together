const opponent = side => side === 'w' ? 'b' : 'w'
const sign = side => side === 'w' ? 1 : -1
const owner = count => count > 0 ? 'w' : count < 0 ? 'b' : null

export function createBackgammonGame() {
  const points = Array(24).fill(0)
  points[23]=2;points[12]=5;points[7]=3;points[5]=5
  points[0]=-2;points[11]=-5;points[16]=-3;points[18]=-5
  return { points, bar:{w:0,b:0}, off:{w:0,b:0}, turn:'w', dice:[], used:[], status:'Белые бросают кубики', history:[], finished:false, winner:null }
}

function open(game, target, side){return owner(game.points[target])!==opponent(side)||Math.abs(game.points[target])<2}
function allHome(game, side){
  if(game.bar[side])return false
  return game.points.every((count,index)=>owner(count)!==side||(side==='w'?index<6:index>17))
}

function destination(from, die, side){
  if(from==='bar')return side==='w'?24-die:die-1
  return from+(side==='w'?-die:die)
}

function canBearOff(game, from, die, side){
  if(!allHome(game,side))return false
  const distance=side==='w'?from+1:24-from
  if(die===distance)return true
  if(die<distance)return false
  return !game.points.some((count,index)=>owner(count)===side&&(side==='w'?index>from:index<from))
}

export function backgammonLegalMoves(game) {
  if(game.finished||!game.dice.length)return []
  const side=game.turn,result=[]
  for(const die of [...new Set(game.dice)]){
    if(game.bar[side]){
      const to=destination('bar',die,side)
      if(open(game,to,side))result.push({from:'bar',to,die})
      continue
    }
    for(let from=0;from<24;from++){
      if(owner(game.points[from])!==side)continue
      const to=destination(from,die,side)
      if(to>=0&&to<24&&open(game,to,side))result.push({from,to,die})
      else if((to<0||to>23)&&canBearOff(game,from,die,side))result.push({from,to:'off',die})
    }
  }
  return result
}

function nextTurn(game){
  game.turn=opponent(game.turn);game.dice=[];game.used=[]
  game.status=`${game.turn==='w'?'Белые':'Чёрные'} бросают кубики`
}

export function rollBackgammonDice(game, side, values) {
  if(game.finished||game.turn!==side||game.dice.length)return null
  const rolled=values||[1+Math.floor(Math.random()*6),1+Math.floor(Math.random()*6)]
  if(!Array.isArray(rolled)||rolled.length!==2||rolled.some(value=>!Number.isInteger(value)||value<1||value>6))return null
  const next={...game,points:[...game.points],bar:{...game.bar},off:{...game.off},history:[...game.history],dice:rolled[0]===rolled[1]?Array(4).fill(rolled[0]):[...rolled],used:[]}
  next.history.push({type:'roll',side,values:[...rolled]})
  next.status=`Ход ${side==='w'?'белых':'чёрных'}: ${rolled.join(' и ')}`
  if(!backgammonLegalMoves(next).length){next.history.push({type:'pass',side});nextTurn(next)}
  return next
}

export function playBackgammonMove(game, side, from, to, die) {
  if(game.finished||game.turn!==side)return null
  const move=backgammonLegalMoves(game).find(item=>item.from===from&&item.to===to&&item.die===die)
  if(!move)return null
  const next={...game,points:[...game.points],bar:{...game.bar},off:{...game.off},history:[...game.history],dice:[...game.dice],used:[...game.used]}
  if(from==='bar')next.bar[side]--
  else next.points[from]-=sign(side)
  if(to==='off')next.off[side]++
  else{
    if(owner(next.points[to])===opponent(side)&&Math.abs(next.points[to])===1){next.points[to]=0;next.bar[opponent(side)]++}
    next.points[to]+=sign(side)
  }
  next.dice.splice(next.dice.indexOf(die),1);next.used.push(die)
  next.history.push({type:'move',side,from,to,die})
  if(next.off[side]===15){
    next.finished=true;next.winner=side
    const loser=opponent(side),backgammon=next.bar[loser]>0||next.points.some((count,index)=>owner(count)===loser&&(side==='w'?index<6:index>17))
    const gammon=next.off[loser]===0
    next.result=backgammon?'Кокс':gammon?'Марс':'Обычная победа'
    next.status=`Победили ${side==='w'?'белые':'чёрные'}. ${next.result}.`
  }else if(!next.dice.length||!backgammonLegalMoves(next).length)nextTurn(next)
  else next.status=`Ход ${side==='w'?'белых':'чёрных'} · осталось: ${next.dice.join(', ')}`
  return next
}
