const colors=['red','yellow','green','blue']
const other=role=>role==='host'?'guest':'host'
const playable=(card,game)=>!card.color||card.color===game.currentColor||card.value===game.discard.at(-1).value
const clone=game=>({...game,deck:[...game.deck],discard:[...game.discard],hands:{host:[...game.hands.host],guest:[...game.hands.guest]},unoDeclared:{...game.unoDeclared},history:[...game.history]})

function makeDeck(){
  const deck=[];let id=0
  for(const color of colors){
    deck.push({id:id++,color,value:'0'})
    for(const value of ['1','2','3','4','5','6','7','8','9','skip','reverse','draw2'])for(let n=0;n<2;n++)deck.push({id:id++,color,value})
  }
  for(let n=0;n<4;n++){deck.push({id:id++,color:null,value:'wild'});deck.push({id:id++,color:null,value:'wild4'})}
  return deck
}
function shuffle(cards,random=Math.random){for(let i=cards.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[cards[i],cards[j]]=[cards[j],cards[i]]}return cards}
function refill(game){if(game.deck.length)return;const top=game.discard.pop();game.deck=shuffle(game.discard);game.discard=[top]}
function draw(game,role,count){for(let i=0;i<count;i++){refill(game);if(game.deck.length)game.hands[role].push(game.deck.pop())}}
function finishTurn(game,role){game.unoDeclared[role]=false;game.turn=other(role);game.phase='play';game.drawnCardId=null;game.status=`Ход ${game.turn==='host'?'ведущего':'друга'}`}
function finishWinner(game){if(game.tentativeWinner){game.finished=true;game.winner=game.tentativeWinner;game.status=`Победил ${game.winner==='host'?'ведущий':'друг'}!`}}

export function createUnoGame(random=Math.random){
  const deck=shuffle(makeDeck(),random),hands={host:[],guest:[]}
  for(let i=0;i<7;i++){hands.host.push(deck.pop());hands.guest.push(deck.pop())}
  let first=deck.pop()
  while(!first.color||['draw2','skip','reverse'].includes(first.value)){deck.unshift(first);shuffle(deck,random);first=deck.pop()}
  return {deck,discard:[first],hands,currentColor:first.color,turn:'host',phase:'play',drawnCardId:null,pendingWild4:null,unoDeclared:{host:false,guest:false},history:[],status:'Ход ведущего',finished:false,winner:null,tentativeWinner:null}
}

export function declareUno(game,role){if(game.finished||game.turn!==role||game.hands[role].length!==2)return null;const next=clone(game);next.unoDeclared[role]=true;next.status='UNO объявлено';return next}

export function playUnoCard(game,role,index,chosenColor){
  if(game.finished||game.turn!==role||!['play','drawn'].includes(game.phase))return null
  const card=game.hands[role][index]
  if(!card||!playable(card,game)||(game.phase==='drawn'&&card.id!==game.drawnCardId))return null
  if(!card.color&&!colors.includes(chosenColor))return null
  const next=clone(game),hadMatchingColor=next.hands[role].some((item,i)=>i!==index&&item.color===game.currentColor)
  next.hands[role].splice(index,1);next.discard.push(card);next.currentColor=card.color||chosenColor;next.history.push({type:'play',role,card:{color:card.color,value:card.value},chosenColor:next.currentColor})
  if(next.hands[role].length===1&&!next.unoDeclared[role]){draw(next,role,2);next.history.push({type:'unoPenalty',role})}
  if(!next.hands[role].length)next.tentativeWinner=role
  next.drawnCardId=null
  const foe=other(role)
  if(card.value==='wild4'){
    next.pendingWild4={offender:role,challenger:foe,legal:!hadMatchingColor};next.phase='wild4';next.turn=foe;next.status='Принять +4 или оспорить?';return next
  }
  if(card.value==='draw2'){draw(next,foe,2);next.turn=role;next.phase='play';next.status=`${foe==='host'?'Ведущий':'Друг'} берёт 2. Ход снова.`;finishWinner(next);return next}
  if(card.value==='skip'||card.value==='reverse'){next.turn=role;next.phase='play';next.status='Соперник пропускает ход';finishWinner(next);return next}
  finishTurn(next,role);finishWinner(next);return next
}

export function drawUnoCard(game,role){
  if(game.finished||game.turn!==role||game.phase!=='play')return null
  const next=clone(game);draw(next,role,1);const card=next.hands[role].at(-1);next.history.push({type:'draw',role})
  if(card&&playable(card,next)){next.phase='drawn';next.drawnCardId=card.id;next.status='Сыграйте взятую карту или завершите ход'}else finishTurn(next,role)
  return next
}
export function keepUnoCard(game,role){if(game.finished||game.turn!==role||game.phase!=='drawn')return null;const next=clone(game);finishTurn(next,role);return next}

export function resolveWild4(game,role,challenge){
  if(game.finished||game.phase!=='wild4'||game.pendingWild4?.challenger!==role)return null
  const next=clone(game),pending=next.pendingWild4
  if(!challenge){draw(next,role,4);next.turn=pending.offender;next.status='Соперник взял 4 и пропустил ход'}
  else if(pending.legal){draw(next,role,6);next.turn=pending.offender;next.status='Оспаривание не удалось: соперник взял 6'}
  else{draw(next,pending.offender,4);next.turn=role;next.status='Оспаривание удалось: нарушитель взял 4'}
  next.pendingWild4=null;next.phase='play';finishWinner(next);return next
}

export function unoSnapshot(game,role){
  return {...game,deck:undefined,hands:undefined,hand:game.hands[role].map(card=>({...card})),opponentCount:game.hands[other(role)].length,pendingWild4:game.pendingWild4?{challenger:game.pendingWild4.challenger}:null}
}
