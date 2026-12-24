# speaker -> category -> list of (emotion, caption, spoken form or None)
# emotions: cheer scream rage panic smug sad laugh calm
S={}
def add(sp,txt):
    d=S.setdefault(sp,{}); cat=None
    for ln in txt.strip().split('\n'):
        ln=ln.strip()
        if not ln: continue
        if ln[0]=='#': cat=ln[1:].strip(); d.setdefault(cat,[]); continue
        emo,rest=ln.split(' ',1); cap,_,say=rest.partition(' | '); d[cat].append((emo,cap.strip(),say.strip() or None))
SAY={'Okafor':'Okaafor','Lindqvist':'Lindkvist','Moreau':'Moroh'}
D={'kestrel':'Kestrel','okafor':'Okafor','marlowe':'Marlowe','ishida':'Ishida','varga':'Varga','lindqvist':'Lindqvist','moreau':'Moreau'}
add('lead',"""
#th_coast
cheer Sunshine, sea, and a barrier you really don't want to meet. Lovely.
#th_forest
cheer Trees on both sides, and they are not going to move for you!
#th_desert
cheer Hot sand, hot tyres, and some very hot tempers!
#th_alpine
cheer Racing on top of the world today. Don't look down!
#th_city
cheer Under the lights! Oh, I love a night race!
#th_volcano
panic That's real lava, by the way. Real lava. Who signed this off?
#th_blossom
calm Isn't it pretty? It won't be, in about four minutes.
#go
scream Lights out, and away they go!
scream Go, go, go! They're off!
scream And we are racing! Oh, listen to that!
scream Here we go! Hold on to something!
#perfect
scream Oh, what a start! Like a rocket!
scream Look at that launch! Where did that come from?
#overtake
cheer Oh, what a move! What a move!
cheer Up the inside! Yes! That is so, so good!
cheer Round the outside! You are joking!
cheer Gone! He didn't even see it coming!
laugh Ha! Oh, that was naughty! I loved it!
cheer Late, late on the brakes, and through!
cheer And another one! There's no stopping this!
#takelead
scream New leader! It's you! You're leading the race!
scream You're in front! Oh, listen to this crowd!
#lostplace
sad Oh no. No, no. They've got you on the inside.
panic Oh, watch it! Too late! You've lost the place!
sad Ah, that's a shame. Come on, get it back.
#fastest
scream Fastest lap! Oh, that was enormous!
scream Purple! Purple! That is outrageous!
#final
scream Final lap! This is it, everybody!
scream One lap to go! I can hardly breathe!
#close
panic Oh, this is close. This is too close! I can't look!
panic Nose to tail! Somebody has to give! Somebody has to!
#youwin
scream You've won it! You have actually won it!
scream Yes! What a drive! Oh, I'm going to cry!
scream Victory! Take a bow! Take ten bows!
#podium
cheer On the podium! Oh, you earned that one!
#finish
sad Well. That's the flag. Not today, I'm afraid.
calm Across the line. It wasn't pretty, but we got there.
#champion
scream Champion! You are the champion! I've lost my voice!
#youcrash
panic Oh no! Oh, that's massive! That is massive!
panic Bang! Oh my word! Are you all right in there?
sad Oh, no. It was going so well, too.
laugh Oh dear! Ha! Sorry. Sorry, that's not funny.
#wall
panic Ooh! That's the wall! That's definitely the wall!
laugh Ha! And the barrier says hello!
panic Ouch! Oh, I felt that one up here!
#contact
panic Contact! Oh, they've touched! They've touched!
cheer Wheel to wheel! Neither of them is backing out!
#drift
cheer Look at that slide! Oh, that is gorgeous!
laugh Completely sideways! And loving it, apparently!
#flying
cheer Flat out! Look at the speed of this thing!
#near
panic Oh! How did that miss? How did that miss?
panic A whisker! There was a whisker in it!
#bridge
cheer Over the bridge we go! Don't lift!
#air
scream Airborne! All four wheels! They're flying!
#rain
panic Oh, here it comes. Here comes the rain! Hold tight!
#storm
panic Thunder! Lightning! This is absolute mayhem!
#snow
laugh It's snowing! They're racing in the snow! Who does this?
#fog
panic Where's the track gone? I can't see a thing!
#elim
cheer And you are out! Goodbye! Mind the step!
sad That's them gone. Cruel game, this.
#record
scream New record! Smashed it! Absolutely smashed it!
#ghost
calm Just you, and the clock. No excuses. Off you go.
#tornado
panic Tornado! There is an actual tornado on the track!
#comeback
scream What a comeback! I don't believe what I'm seeing!
#pbp_lead
calm Still in front. Nice and tidy. Don't get clever.
cheer Clear road ahead, and everybody else in the mirrors!
panic They're coming back at you! Look at that gap shrink!
calm Now, leading is one thing. Staying there is another.
#pbp_mid
cheer They are right there! Go on, go and get them!
calm Stuck in the middle of the pack here. Elbows out.
panic Somebody's going to blink in a minute. I hope it's not us.
cheer Reeling them in! A tenth here, a tenth there!
#pbp_last
sad Dead last. It's a lonely place, that.
calm Right. Last. The good news is, you can't drop any further.
laugh Lovely view from back there. You can see everybody!
#battle
cheer Look behind! They're having a proper scrap back there!
panic Two of them, side by side! There isn't room for that!
#early
panic First lap, cold tyres, no brains at all! Careful, everyone!
cheer They're three wide! Three wide! It's lap one, you lunatics!
#half
calm Halfway, then. And I have already bitten off all my nails.
#c1a
calm You know, I had a go in one of these once.
#c2a
calm Did you see the breakfast they put on this morning?
#c3a
smug I did say this would happen. I did say.
#c4a
calm What do you reckon they're thinking about out there?
#c5a
laugh Somebody's waving at us! Hello! Hello, down there!
#c6a
sad My mum's watching today. She still thinks this is a phase.
#c7a
smug I could do that. Honestly. How hard can it be?
#c8a
calm Two hundred miles an hour, and they can't hear a word we say.
""")
for k,n in D.items():
    s=SAY.get(n,n); g={'ishida':'she','varga':'she','moreau':'she'}.get(k,'he')
    f=lambda t: f"{t.replace('@',n)} | {t.replace('@',s)}"
    add('lead',f"""
#lead_{k}
cheer {f('And @ takes the lead! Oh, this is good!')}
#wreck_{k}
panic {f('Oh! @ is out! Did you see that? Huge!')}
panic {f("Oh no, that's @! That is a very big accident!")}
#passed_{k}
panic {f('@ comes through! Oh, come on! Fight back!')}
#pass_{k}
cheer {f("You've got @! Oh, what a pass!")}
laugh {f("Ha! Straight past @! {} won't like that!".format(g.capitalize()))}
#win_{k}
cheer {f('@ wins it! Well, fair play. Fair play.')}
""")
add('colour',"""
#b_overtake
cheer So late! So brave! Oh, I love it!
laugh Ooh, that was cheeky! That was so cheeky!
smug Now that, is how you do it.
#b_crash
sad Oh, the mechanics. Look at their little faces.
laugh There are bits absolutely everywhere!
panic Oh, I can't watch. Tell me when it's over.
#b_wall
smug That wall was there yesterday, too.
laugh Ha! Who put that there?
#b_contact
cheer Elbows out! Oh, fantastic!
panic Ooh, they'll be having words about that!
#b_drift
cheer The tyres hate it! I love it!
#b_win
scream I've got goosebumps! Actual goosebumps!
cheer That was a masterclass. I mean it. Wow.
#b_lost
calm Shake it off. Plenty of time. Breathe.
#b_close
panic Oh, my heart. My heart can't take this!
#b_final
scream Everything you've got! Right now! Go!
#b_row
laugh Ooh, it's all kicking off!
laugh Handbags! Handbags at three hundred!
smug I could listen to this all day.
#enc
cheer You're doing brilliantly! Keep pushing!
calm You've got this. Honestly. You've got this.
cheer They're catchable! Go on, go on!
#c1b
laugh You did not! You got stuck in the seat!
#c2b
smug I saw you put six sausages in your coat.
#c3b
laugh You say that every week! Every single week!
#c4b
smug Lunch. It's always lunch.
#c5b
laugh That's a marshal. He's telling you to sit down.
#c6b
calm Aw. Hello, mum! He's doing ever so well!
#c7b
laugh You drove into a bollard. This morning. In the car park.
#c8b
smug Lucky them.
""")
add('eng',"""
#hello
calm Radio check. Yeah, loud and clear. Have fun out there.
#boost
cheer Battery's full! Use the boost, use the boost!
calm You've got boost, whenever you fancy it.
#slip
cheer Lovely tow! Now pull out, and go, go!
#dmg
panic Front wing's gone! Grab an energy cell, quick!
#dmg2
panic You're on fire! No, really! You are on fire!
#crash
panic Talk to me! Are you okay? Okay. Okay, good. New car.
calm Right. Forget that happened. Off we go again.
#p1
cheer You're leading! Ha! Look at you! Clear track ahead!
#p2
cheer P two! The leader's right there! Go and get him!
#laps
calm Good lap, that. Same again, please.
cheer Oh, nice! Really nice rhythm! Keep it coming!
#final
panic Last lap! Last lap! Leave nothing out there!
#win
scream Yes! Get in there! P one! You beauty!
scream We won! We won! I'm hugging a complete stranger!
#pod
cheer Podium! Oh, brilliant job! I'm so proud of you!
#lose
sad Heads up. We'll have them next time. Promise.
#grip
panic It's soaking! Brake early! Earlier than that!
#behind
panic Car behind! He's right there! Cover the inside!
#oil
panic Oil! Oil on the track! Mind the oil!
#twister
panic That is a tornado! Go round it! Go round it!
#defend
rage Oi! Leave my driver alone! That was fair!
rage Tell your driver to try using his mirrors!
#guilty
smug Yeah. That one was on us. Just look sorry.
calm Easy, easy! Race them! Don't ram them!
#theirs
rage That was all them! Go and get them back!
#watch
smug Careful. I think you've made an enemy.
#mood
calm How are you feeling? Good? You look good from here.
laugh The boys have just dropped a sandwich in the gearbox. Don't worry about it.
sad I'll be honest, I'm a nervous wreck down here.
""")
add('steward',"""
#warn
smug Race control. We saw that. Please stop it.
#pen
smug Race control. Five second penalty, for driving like that.
#clear
calm Race control. No further action. Calm down, everybody.
""")
def rival(sp,rows): add(sp,rows)
rival('kestrel',"""
#hit
rage Hey! Paint costs money, pal!
rage Seriously? There's a whole track over there!
#angry
rage That's twice! Twice! Are you even looking?
rage Oh, you wanna play rough? Okay! Let's play rough!
#wreck
panic Whoa, whoa, whoa! Oh, come on! Are you kidding me?
#revenge
smug Hey, buddy. Remember me? Payback time.
#sorry
laugh Ha! Okay, my bad! Mostly my bad!
#taunt
laugh Bye bye! Wave to the camera!
#respect
cheer Oh, that was slick! Okay! I see you!
#win
scream Woo! Too easy! Somebody frame that!
#lose
sad Yeah. Enjoy it. You won't get another one.
#row
rage Move over! You drive like my grandmother!
#retort
smug Aw. You gonna cry about it?
#chat
laugh Man, I love this job! Woo!
smug Is anybody else out here? No? Just me?
""")
rival('okafor',"""
#hit
panic Whoa, whoa! Easy, my friend, easy!
sad Ah, that was my good wing.
#angry
rage I was being nice! I am finished being nice!
rage Again? Again! What did I ever do to you?
#wreck
panic I am on fire! Actual fire! Somebody!
#revenge
smug Hello, my friend. I am right behind you.
#sorry
laugh Sorry! Sorry, sorry! That was me!
#taunt
laugh Coming through! Beautiful day for it!
#respect
laugh Ha! What a pass! Respect, my friend!
#win
scream Yes! Yes! Somebody call my mother! I won!
#lose
sad Well raced. I will go and sit quietly now.
#row
rage You are blocking the whole road! The whole road!
#retort
laugh Ha! The door was open! I walked in!
#chat
cheer Oh, she is singing today! Listen to this engine!
""")
rival('marlowe',"""
#hit
rage I say! Do you mind?
rage That is simply not how we do things!
#angry
rage In my day, sir, you'd have been banned!
rage You absolute hooligan! Take away his licence!
#wreck
rage Outrageous! Thirty years of racing! Taken out by that clown!
#revenge
smug Right then, sunshine. The gloves are off.
#sorry
calm Terribly sorry, old thing. Didn't see you there.
#taunt
smug Experience, dear boy. Experience.
#respect
cheer Oh, rather good, that! Rather good!
#win
cheer Still got it! Ha! Never lost it!
#lose
sad Hmph. The sun was in my eyes.
#row
rage Would you kindly get out of my way!
#retort
rage Oh, do learn to drive, you buffoon!
#chat
sad My back is absolutely killing me.
""")
rival('ishida',"""
#hit
rage Unnecessary contact! Completely unnecessary!
smug You missed your braking point. By quite a lot.
#angry
rage Second contact! I am keeping a list!
smug Your driving is a statistical embarrassment.
#wreck
rage Car destroyed! Reason? Him! It was him!
#revenge
smug Revenge, calculated.
#sorry
sad My error. I apologise.
#taunt
smug Exactly as predicted.
#respect
calm Hm. Efficient. Well done.
#win
cheer Yes! Optimal result! Optimal! Ha!
#lose
sad I will study the data. All night, probably.
#row
rage Four tenths too slow! Move! Please move!
#retort
smug Your opinion is noted. And deleted.
#chat
panic Something is rattling. Why is something rattling?
""")
rival('varga',"""
#hit
rage Hey! What is wrong with you?
rage Watch it! I am driving here!
#angry
rage Are you crazy? I will find you in the paddock!
rage Touch me one more time! I dare you! I dare you!
#wreck
rage No, no, no! He is a maniac! A maniac!
#revenge
rage Now, you are mine! No mercy!
#sorry
laugh Oops! Ha! You were in my way!
#taunt
laugh Too slow! Go home! Bye!
#respect
cheer Okay! Okay, that was beautiful! I hate it!
#win
scream Yes! Bow down! Everybody, bow down!
#lose
rage I want a rematch! Now! Right now!
#row
rage Move, move, move, you tractor!
#retort
rage Say that to my face, you coward!
#chat
smug I am the best looking driver here. This is a fact.
""")
rival('lindqvist',"""
#hit
calm Ouch. Rude.
smug That was not polite.
#angry
calm I am now furious. This is my furious voice.
smug Again. Wonderful. Thank you so much.
#wreck
calm I appear to be on fire.
sad My race is over. So is my car. I blame you.
#revenge
smug I have decided to be unpleasant.
#sorry
calm Oh. Was that your car? Sorry.
#taunt
calm Goodbye.
#respect
calm That was good. I am almost smiling.
#win
calm I won. I am very excited. Can you tell?
#lose
sad Congratulations. I will go and sit in the snow.
#row
smug Excuse me. You are in the way of my victory.
#retort
calm No. Just, no.
#chat
sad It is very hot in here. I miss the dark.
""")
rival('moreau',"""
#hit
rage Mais non! My beautiful car! | May non! My beautiful car!
smug What is this? Bumper cars?
#angry
rage You are a barbarian! A barbarian, in a helmet!
rage Enough! I will write a very angry letter!
#wreck
sad Disaster. Tragedy. My poor, poor car.
#revenge
smug Now, we dance. And I will lead.
#sorry
laugh Pardon! I was admiring the view!
#taunt
laugh Au revoir, my friend! | Oh revwar, my friend!
#respect
cheer Magnifique! Oh, I applaud! | Manyifeek! Oh, I applaud!
#win
cheer Of course I won! It was art!
#lose
sad You were lucky. I was elegant.
#row
rage You park on the racing line? Incredible!
#retort
smug I do not argue with amateurs.
#chat
sad Nobody here understands coffee. Nobody.
""")
add('place',"""
#in_Melbourne
cheer Melbourne! The lake, the sunshine, and a brand new season!
#in_Shanghai
cheer Shanghai! Flat out, under those giant wings!
#in_Suzuka
cheer Suzuka! Oh, the drivers adore this place! | Soo-zooka! Oh, the drivers adore this place!
#in_Sakhir
cheer Sakhir! Floodlights in the desert! Beautiful! | Sa-keer! Floodlights in the desert! Beautiful!
#in_Jeddah
panic Jeddah! Walls on both sides, and nowhere to hide! | Jedda! Walls on both sides, and nowhere to hide!
#in_Miami
cheer Miami! Palm trees, pastel hotels, and terrible shirts!
#in_Montreal
cheer Montreal! An island, a river, and one very hard wall!
#in_Monaco
panic Monaco! The tightest streets on earth! Don't blink!
#in_Barcelona
cheer Barcelona! They know every inch of this one. Or they should.
#in_Spielberg
cheer Spielberg! Straight up a mountain, and straight back down! | Speelberg! Straight up a mountain, and straight back down!
#in_Silverstone
cheer Silverstone! Home of British racing! Oh, listen to them!
#in_Spa
cheer Spa! The forest, the hill, the greatest of them all! | Spah! The forest, the hill, the greatest of them all!
#in_Budapest
calm Budapest. Hot, twisty, and it never lets you breathe.
#in_Zandvoort
cheer Zandvoort! Sand dunes, tulips, and a wall of orange! | Zandfort! Sand dunes, tulips, and a wall of orange!
#in_Monza
cheer Monza! The temple of speed! Hold on to your helmet!
#in_Madrid
cheer Madrid! Brand new, very fast, and nobody knows what they're doing!
#in_Baku
panic Baku! Castle walls, and no room at all! Breathe in! | Bah-koo! Castle walls, and no room at all! Breathe in!
#in_Singapore
cheer Singapore! The whole city's glowing tonight!
#in_Austin
cheer Austin! Up the big red hill, and into the unknown!
#in_Mexico City
cheer Mexico City! Oh, feel that stadium shaking!
#in_São Paulo
cheer São Paulo! Down into the bowl! Here comes the noise! | Sow Pow-lo! Down into the bowl! Here comes the noise!
#in_Las Vegas
laugh Las Vegas! Neon, noise, and some very bad decisions!
#in_Lusail
cheer Lusail! Gold in the desert, under the lights! | Loo-sail! Gold in the desert, under the lights!
#in_Abu Dhabi
sad Abu Dhabi. Last one of the year. I'm going to miss this.
#at_Eau Rouge
scream Eau Rouge! Foot down! Up, up, up! | Oh Rooj! Foot down! Up, up, up!
#at_Old City
panic The castle! Oh, breathe in! Breathe in!
#at_The Globe
laugh Look at the size of that thing!
#at_130R
panic One-thirty R! Don't lift! Don't you dare lift! | One thirty Are! Don't lift! Don't you dare lift!
#at_Wall of Champions
panic The Wall of Champions! Careful! Oh, careful!
#at_Senna S
cheer Down the hill they go! Into the S! | Down the hill they go! Into the ess!
#at_Big Red
laugh It's a wall! It's an actual wall! Up you go!
#star1
cheer That's a star! Oh, lovely job!
#star2
cheer Two stars! Oh, that was special!
#star3
scream Three stars! That is perfection! Perfection!
#soclose
sad Oh, so close to another star. One more go?
#unlock
cheer New colours unlocked! Go on, try them on!
#streak
cheer That's a winning streak! Who is going to stop this?
""")
if __name__=='__main__': print({k:sum(map(len,v.values())) for k,v in S.items()}, sum(len(l) for v in S.values() for l in v.values()))
