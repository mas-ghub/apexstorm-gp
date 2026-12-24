# the strong language pack: only downloaded and played when the setting is on
from script4 import S as CLEAN, D, SAY
import script4
KEEP=dict(CLEAN); script4.S=X={}
def add(sp,txt): script4.add(sp,txt)
add('kestrel',"""
#hit
rage Hey, asshole! There's a whole goddamn track over there!
rage What the hell was that, you absolute dipshit?
#angry
rage Again? Again? Are you fucking blind, man?
rage That's it! I'm gonna park this thing right up your ass!
#block
rage Get out of the goddamn way, you dopey son of a bitch!
rage Any day now, dickhead! Some of us have got places to be!
#mock
laugh Ha! Oh, holy shit! Did you see that? What a dumbass!
#passed
rage Oh, bullshit! No way! No fucking way!
#taunt
laugh See ya, shithead! Eat my dust!
#wreck
panic Oh shit, oh shit, oh shit! Son of a bitch!
#retort
smug Aw. Go cry about it, you big baby.
#revenge
smug Hey, asshole. Guess who.
#lose
sad Well, shit. I got beat by that clown.
#win
scream Woo! Fuck yeah! Did you see that? Did you see that?
""")
add('okafor',"""
#hit
panic Whoa! What the fuck, my friend? What the actual fuck?
rage You are driving like a drunk goat, you idiot!
#angry
rage I was being nice, you bastard! Nice is finished!
rage Again! You useless, useless bellend!
#block
rage Move your fat arse! Move it! I beg you!
#mock
laugh Ha! Oh no! Oh, you silly bastard! I am crying!
#passed
laugh Ha! You cheeky little shit! Okay! Okay!
#taunt
laugh Bye bye, dickhead! Greetings to your family!
#wreck
panic My arse is on fire! My actual arse is on fire!
#retort
laugh Ha! Kiss my arse, my friend!
#revenge
smug Hello, you little shit. I am right behind you.
#lose
sad I lost. To that knobhead. I will never sleep again.
#win
scream Yes! Fucking yes! Mother! I won, mother!
""")
add('marlowe',"""
#hit
rage I say! Watch it, you utter, utter pillock!
rage What in the name of God's hairy arse was that?
#angry
rage You complete and utter fucking twat!
rage You drive like a man with two left feet and no fucking brain!
#block
rage Out of my way, you pointless little cockwomble!
smug Do pull over, old boy. You're driving like a shopping trolley full of shit.
#mock
laugh Oh, ha ha! Straight in the wall! What a tosser!
#passed
rage Oh, bollocks! Bollocks! Bugger and bollocks!
#taunt
smug Toodle pip, you hopeless wanker.
#wreck
rage Oh, for fuck's sake! That was vintage, you bastard!
#retort
smug Oh, do sod off, there's a good chap.
#revenge
smug Right, you jumped up little prick. The gloves are off.
#lose
sad Beaten by a complete arsehole. How ghastly.
#win
cheer Ha! Still got it! Up yours, the lot of you!
""")
add('ishida',"""
#hit
rage Are you shitting me? That was my good side!
smug Congratulations. You are the first person to miss an entire fucking corner.
#angry
rage I have done the maths! You are ninety nine percent bellend!
rage Second contact! Second! You absolute fucking disaster!
#block
rage Four tenths too slow, and one hundred percent in my fucking way!
#mock
laugh Ha! Analysis complete. You are shit.
#passed
panic No! No, no! That was not in the bloody simulation!
#taunt
smug Exactly as predicted, dickhead.
#wreck
rage Cause of accident? That wanker! That wanker, there!
#retort
smug Your opinion is noted. And shoved up your arse.
#revenge
smug Revenge, calculated. You are so fucked.
#lose
sad All that data. Beaten by a complete muppet.
#win
cheer Yes! Optimal! Fucking optimal!
""")
add('varga',"""
#hit
rage Hey! What is wrong with you, you crazy bastard?
rage Watch where you're going, shit for brains!
#angry
rage I swear to God, I will rip off that wheel and make you eat it!
rage You stupid, stupid, stupid piece of shit!
#block
rage Move! Move, you fucking tractor! Move!
rage My dead grandmother is faster than you! And she was shit!
#mock
laugh Ha ha! Oh, beautiful! Do it again, you idiot!
#passed
rage No! No, no, no! You sneaky little fucker!
#taunt
laugh Too slow, loser! Go home and cry!
#wreck
rage My car! My fucking car! I kill him! I kill him!
#retort
rage Say that to my face, you spineless wanker!
#revenge
rage I am coming for you, you little shit! No mercy!
#lose
rage Bullshit! It is all bullshit! I want a rematch!
#win
scream Yes! In your face! In all of your stupid faces!
""")
add('lindqvist',"""
#hit
calm Ouch. You are a dickhead.
smug Thank you. I did not need that wing. You absolute tit.
#angry
calm I am now very angry. Fuck you. That was me shouting.
smug Again. Wonderful. What a gigantic bellend you are.
#block
calm Excuse me. You are slow, and you smell of shit.
smug I have seen glaciers move faster than this fucking idiot.
#mock
calm Oh. You crashed. Ha. Ha. Ha.
smug That was shit. I enjoyed it very much.
#passed
sad Oh. Bollocks.
#taunt
calm Goodbye, wanker.
#wreck
calm I appear to be on fire. Shit.
#retort
calm No. Piss off.
#revenge
smug I have decided to ruin your whole fucking day.
#lose
sad I lost to you. I will go and lie in the snow, and think about my shit life.
#win
calm I won. Fuck yes. I am very excited.
""")
add('moreau',"""
#hit
rage Mais putain! My beautiful fucking car! | May pootan! My beautiful fucking car!
rage What is this? Bumper cars, for arseholes?
#angry
rage You are a pig! A pig, in a helmet! A shit pig!
rage Enough! You drive like my cat, and my cat is a dickhead!
#block
rage You park? Here? On the racing line? You giant arse!
#mock
laugh Ha! Oh, magnifique! What a fantastic idiot! | Ha! Oh, manyifeek! What a fantastic idiot!
#passed
rage Merde! Merde, merde, merde! | Maird! Maird, maird, maird!
#taunt
laugh Au revoir, dickhead! | Oh revwar, dickhead!
#wreck
sad My car is dead. My soul is dead. It is all shit.
#retort
smug I do not argue with arseholes. It only encourages them.
#revenge
smug Now, we dance, you little turd.
#lose
sad You were lucky. I was elegant. You were a lucky, ugly bastard.
#win
cheer Of course I won! Look at me! I am fucking gorgeous!
""")
add('eng',"""
#crash
panic Oh, for fuck's sake! Are you all right? You're all right. You absolute donkey.
rage What the fuck was that? What was that? There was nobody near you!
smug Lovely. That's another two million quid. No, no, it's fine. It's fucking fine.
laugh Ha! Sorry. Sorry. That was so shit, though.
#wall
rage That's a wall! You go round it, you complete and utter plum!
smug Wall. That was a wall. We talked about the fucking walls.
#off
rage Get off the grass! It's a car, not a bloody lawnmower!
smug The track's on your left, dickhead. The big grey thing.
laugh Are we having a picnic? Get back on the fucking road!
#slow
rage Put your foot down! You're driving like you've shit yourself!
smug No rush. No, take your time. It's only a fucking race.
#last
sad We're last. We are dead fucking last. My kids are watching this.
smug Good news. You can't get any worse. Oh, hang on. Yes you can.
#p1
cheer You're leading! How the fuck are you leading?
#pass
cheer Yes! Fuck off, mate! See you later!
#lostplace
rage Oh, don't just let him past, you soft shite!
#win
scream Yes! Fucking yes! Get in there, you beautiful bastard!
#lose
sad Well, that was a load of old bollocks, wasn't it?
#final
panic Last lap! Come on! Stop pissing about!
#defend
rage Oi! That's my idiot! Only I get to call him a twat!
#guilty
smug Yeah. That was us. We're the arseholes.
#theirs
rage What a prick! Go on, go and get the bastard!
#dmg
panic Your front wing's fallen off! What have you done? What the fuck have you done?
#idle
smug Any time you're ready, your majesty. The green light means go.
rage Are you asleep? Oi! Dickhead! Go!
#backwards
rage You're going the wrong way! The wrong fucking way!
#mood
sad I could've been a dentist. My mum wanted me to be a dentist. But no. I got you.
laugh I've got fifty quid on you to finish. Finish! That's how low we're aiming, you muppet.
""")
add('lead',"""
#go
scream Lights out! Go, go, go! Shift your arses!
#overtake
cheer Oh, you beauty! What a fucking move!
laugh Straight up the inside! Oh, you filthy bastard!
#youcrash
panic Oh shit! Oh, that's huge! Oh, that is a proper fucking mess!
laugh Oh, you complete muppet! Ha! Straight in!
rage What was that? What the bloody hell was that?
#wall
laugh Bang! Hello, wall! You absolute bellend!
panic Oh, bollocks! That's going to leave a mark!
#lostplace
sad Oh, for God's sake. You've just let him go. You wet lettuce.
#youwin
scream You've won! You've only gone and fucking won it!
#finish
smug And there's the flag. That was shit, wasn't it? Let's be honest.
#pbp_last
smug Dead last. Honestly, my nan could do better. And she's been dead for years.
#air
scream Holy shit! They're flying! They're actually flying!
#near
panic Fuck me, that was close!
#c9a
calm Have you ever seen anybody drive this badly?
#c10a
smug You know what this race needs?
#c11a
sad Somebody's nicked my bloody sandwich again.
""")
add('colour',"""
#b_crash
laugh Oh, that is embarrassing! What an absolute knobhead!
smug Right. Who gave that twat a licence?
#b_wall
laugh Ha! It's a wall, you daft sod! It doesn't move!
#b_overtake
cheer Fuck me, that was good!
#b_lost
smug Well, that was a bit shit.
#b_win
scream Holy shit! They did it! They only bloody did it!
#b_row
laugh Oh, here we go! Fight! Fight! Fight!
smug Such lovely manners. I'd wash their mouths out.
#c9b
laugh Yes. You. In the car park. Every fucking morning.
#c10b
smug For you to shut up?
#c11b
laugh It had your name on it. It was delicious. Fuck you.
""")
add('steward',"""
#warn
smug Race control. Will the driver in question please stop being a dick.
#pen
smug Race control. Five second penalty, for being a massive bellend.
#clear
calm Race control. We've looked at it. Nobody gives a shit.
""")
X=script4.S; script4.S=KEEP
if __name__=='__main__': print({k:sum(map(len,v.values())) for k,v in X.items()}, sum(len(l) for v in X.values() for l in v.values()))
