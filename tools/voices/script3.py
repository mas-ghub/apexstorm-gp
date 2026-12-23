# each category: (tier, [lines]). tier 0 calm, 1 lively, 2 excited, 3 screaming
D={'kestrel':'Kestrel','okafor':'Okafor','marlowe':'Marlowe','ishida':'Ishida','varga':'Varga','lindqvist':'Lindqvist','moreau':'Moreau'}
SAY={'Okafor':'Okaafor','Lindqvist':'Lindkvist','Moreau':'Moroh'}
CAST={
 'lead':([('bm_george',.55),('bm_fable',.45)],'en-gb',1.2,0),'colour':([('bf_lily',.6),('bf_alice',.4)],'en-gb',1.18,0),
 'eng':([('bm_daniel',1)],'en-gb',1.16,1),'steward':([('bf_isabella',1)],'en-gb',1.05,1),
 'kestrel':([('am_liam',1)],'en-us',1.16,1),'okafor':([('am_fenrir',1)],'en-us',1.12,1),'marlowe':([('bm_fable',1)],'en-gb',1.1,1),
 'ishida':([('af_kore',.7),('jf_alpha',.3)],'en-us',1.06,1),'varga':([('if_sara',1)],'en-gb',1.18,1),'lindqvist':([('bm_lewis',1)],'en-gb',1.02,1),'moreau':([('ff_siwis',.5),('bf_alice',.5)],'en-gb',1.08,1)}
S={}
S['lead']={
 'th_coast':(1,["The Riviera! Sunshine, sea, and flat out all the way!"]),'th_forest':(1,["Greenwood! Fast, narrow, and absolutely terrifying!"]),'th_desert':(1,["Mirage! Hot sand, hot tyres, hot tempers!"]),
 'th_alpine':(1,["Glacier! Racing on top of the world!"]),'th_city':(1,["Neon Harbour! The big one! Under the lights!"]),'th_volcano':(1,["Caldera! That is real lava, people! Real lava!"]),'th_blossom':(1,["Blossom Valley! Gorgeous! And vicious!"]),
 'go':(3,["Go, go, go! They're away!","And it's go! Look at them launch!","Lights out! Here we go!","Green light! They're off!","Away they go! What a noise!"]),
 'perfect':(3,["Oh, what a start! Like a rocket!","Perfect launch! Sensational!"]),
 'overtake':(2,["Oh! What a move!","Up the inside! Yes!","Round the outside! You are joking!","Gone! Just like that!","Through! Brilliant! Absolutely brilliant!","Another one! Unstoppable!","Late on the brakes, and through!"]),
 'takelead':(3,["New leader! It's you! It's you!","You're in front! The place is going wild!","Into the lead! Listen to that crowd!"]),
 'lostplace':(2,["Oh no, they've got you on the inside!","And you've lost the place!","Swamped! Fight back! Fight back!"]),
 'fastest':(3,["Fastest lap! Wow! Fastest lap of the race!","Purple! Purple! That is outrageous!"]),
 'final':(3,["Final lap! This is it! Final lap!","Last lap! Everything on the line!"]),
 'close':(2,["Nose to tail! I can't look!","Oh, this is close! So, so close!","Side by side! Somebody has to back out!"]),
 'youwin':(3,["You've won it! You have won it! Unbelievable!","Victory! What a drive! What a finish!","Yes! Yes! It's yours! Take a bow!"]),
 'podium':(3,["On the podium! What a fight! Superb!"]),'finish':(1,["Across the line! Tough one today, but what a race!"]),
 'champion':(3,["Champion! You are the champion! Incredible scenes!"]),
 'youcrash':(3,["Oh no! Massive crash! Massive!","Bang! It's exploded! Oh, my word!","That's a huge one! A huge one!"]),
 'wall':(2,["Ooh! Into the barrier!","Clouted the wall! Keep it going!","Ouch! That's going to hurt!"]),
 'contact':(2,["Contact! They've touched!","Bang! Wheel to wheel!","Oh, that's feisty! Look at that!"]),
 'drift':(2,["Look at that slide! Beautiful!","Sideways! Totally sideways!","What car control!"]),
 'flying':(2,["Flat out! Look at that speed!","Three hundred, and climbing!"]),
 'near':(2,["Oh! Missed by a whisker!","How did that not touch?"]),
 'bridge':(2,["Over the bridge! Foot to the floor!"]),'air':(3,["Airborne! All four wheels!","Lift off! They're flying!"]),
 'rain':(2,["Here comes the rain! Hold on tight!"]),'storm':(3,["Lightning! Thunder! This is mayhem!"]),'snow':(2,["It's snowing! They're racing in the snow!"]),'fog':(2,["Where's the track gone? They can't see a thing!"]),
 'elim':(2,["Out! Gone! Goodbye!","Eliminated! Who's next?"]),'record':(3,["New record! Smashed it! Absolutely smashed it!"]),'ghost':(1,["Just you, and the clock! Go get it!"]),
 'tornado':(3,["Tornado! There's a tornado on the track!"]),'comeback':(3,["What a comeback! This is unreal!"]),
}
for k,n in D.items():
    s=SAY.get(n,n)
    S['lead']['lead_'+k]=(2,[f"{s} takes the lead!"]); S['lead']['wreck_'+k]=(3,[f"Oh! {s} is out! Huge explosion!",f"Oh no! {s} has crashed!"])
    S['lead']['passed_'+k]=(2,[f"{s} comes through! Fight back!"]); S['lead']['pass_'+k]=(2,[f"You've got {s}! What a pass!",f"Straight past {s}! Brilliant!"]); S['lead']['win_'+k]=(3,[f"{s} wins it!"])
S['colour']={
 'b_overtake':(2,["So late! So brave! I love it!","Ooh, that was cheeky!","Teach that in schools!"]),'b_crash':(2,["The mechanics are crying!","That was expensive!","There are bits everywhere!"]),
 'b_wall':(1,["The wall was there yesterday, too!"]),'b_contact':(2,["Oh, they'll be talking about that!","Elbows out! Fantastic!"]),'b_drift':(2,["The tyres hate it! I love it!"]),
 'b_win':(2,["I've got goosebumps! Actual goosebumps!","That was a masterclass!"]),'b_lost':(1,["Shake it off! Plenty of time!"]),'b_close':(2,["My heart can't take this!"]),'b_final':(2,["Everything you've got! Right now!"]),
 'b_row':(2,["Ooh, it's all kicking off!","Handbags at three hundred!","I could listen to this all day!"]),'enc':(1,["You're doing brilliantly! Keep pushing!","They're catchable! Go on!","You've got this! Come on!"]),
}
S['eng']={
 'hello':(1,["Radio check! Loud and clear! Let's go racing!"]),'boost':(1,["Battery's full! Use the boost!","Boost ready! Hit it!"]),'slip':(1,["Great tow! Now pull out and pass!"]),
 'dmg':(1,["Front wing's gone! Grab an energy cell!"]),'dmg2':(2,["You're on fire! Get an energy cell, now!"]),'crash':(1,["You okay? Good! New car, let's go again!","Shake it off! Back in the fight!"]),
 'p1':(1,["You're leading! Clear track ahead!"]),'p2':(1,["P two! The leader's right there! Go!"]),'laps':(1,["Great lap! Same again!","Nice rhythm! Keep it coming!"]),'final':(2,["Last lap! Leave nothing out there!"]),
 'win':(3,["Yes! Get in there! P one! P one!"]),'pod':(2,["Podium! Brilliant job! Brilliant!"]),'lose':(1,["Heads up! We go again!"]),'grip':(1,["It's soaking! Brake early!"]),'behind':(1,["Car behind! Cover the inside!"]),
 'oil':(2,["Oil! Oil on the track!"]),'twister':(2,["Tornado! Go round it! Go round it!"]),
 'defend':(1,["Leave my driver alone! That was fair!","Tell your driver to use the mirrors!"]),'guilty':(1,["Yeah, that one was on us. Cool it!","Easy! Race them, don't ram them!"]),'theirs':(1,["That was all them! Go get them back!","Not your fault! Head down, go!"]),'watch':(1,["Careful! You've made an enemy!"]),
}
S['steward']={'warn':(0,["Race control. Warning for dangerous driving."]),'pen':(0,["Race control. Five second penalty. Causing a collision."]),'clear':(0,["Race control. No further action."])}
def rv(h,a,w,r,s,t,q,win,lose,row,ret,dead=0):
    e=(lambda x:max(0,x-2)) if dead else (lambda x:x)
    return {'hit':(e(2),h),'angry':(e(3),a),'wreck':(e(3),w),'revenge':(e(2),[r]),'sorry':(e(1),[s]),'taunt':(e(2),[t]),'respect':(e(1),[q]),'win':(e(3),[win]),'lose':(e(1),[lose]),'row':(e(2),[row]),'retort':(e(2),[ret])}
S['kestrel']=rv(["Hey! Paint costs money, pal!","Seriously? There's a whole track over there!"],["That's twice! Twice! Are you even looking?","You want to play rough? Let's play rough!"],["Are you kidding me? Straight into me!","My car is in four different postcodes!"],"Remember me? Payback time!","Ha! My bad! Mostly!","Bye bye! Wave to the camera!","Alright, that was slick!","Too easy! Somebody frame that!","Enjoy it! You won't get another one!","Move over! You drive like my grandmother!","Oh, cry about it!")
S['okafor']=rv(["Whoa, whoa! Easy, my friend!","That was my good wing!"],["I was being nice! I am finished being nice!","Again? What did I ever do to you?"],["I am on fire! Actual fire!","I had a podium! I had it in my hands!"],"Big man is coming for you now!","Sorry, sorry! That was me!","Coming through! Beautiful day for it!","Ha! What a pass! Respect!","Yes! Yes! Tell my mother I won!","Well raced! Next time, it's mine!","You are blocking the whole road!","The door was open! I walked in!")
S['marlowe']=rv(["I say! Do you mind?","That is not how we do things!"],["In my day, you'd have been banned!","Absolute hooligan! Take away that licence!"],["Outrageous! I demand an inquiry!","Thirty years of racing! Taken out by that clown!"],"Right! The gloves are off, sunshine!","Terribly sorry, old thing!","Experience, dear boy! Experience!","Rather good, that! Rather good!","Still got it! Never lost it!","Hmph! The sun was in my eyes!","Would you kindly get out of my way!","Learn to drive, you buffoon!")
S['ishida']=rv(["Unnecessary contact!","You missed your braking point! By a lot!"],["Second contact! I am keeping a list!","Your driving is a statistical embarrassment!"],["Car destroyed! Reason: him!","Unacceptable! Completely unacceptable!"],"Revenge calculated!","My error. Apologies.","Exactly as predicted!","Efficient overtake. Well done.","Yes! Optimal result!","I will study the data. Then I will beat you.","Four tenths too slow! Move!","Opinion noted! And deleted!")
S['varga']=rv(["Hey! What is wrong with you?","Watch it! I am driving here!"],["Are you crazy? I will find you in the paddock!","Touch me one more time! I dare you!"],["No, no, no! He is a maniac!","You ruined my race, you donkey!"],"Now you are mine! No mercy!","Oops! You were in my way!","Too slow! Go home!","Okay! That was beautiful! I hate it!","Yes! Bow down, everybody!","I want a rematch! Now!","Move, move, move, you tractor!","Say that to my face, you coward!")
S['lindqvist']=rv(["Ouch. Rude.","That was not polite."],["I am now furious. This is my furious voice.","Again. Wonderful. Thank you so much."],["I appear to be on fire.","My race is over. So is my car. I blame you."],"I have decided to be unpleasant.","Oh. Was that your car? Sorry.","Goodbye.","That was good. I am almost smiling.","I won. I am very excited. Can you tell?","Congratulations. I will go and sit in the snow.","Excuse me. You are in the way of my victory.","No. Just no.",1)
S['moreau']=rv(["Mais non! My beautiful car!","What is this? Bumper cars?"],["You are a barbarian! A barbarian in a helmet!","Enough! I will write a very angry letter!"],["Disaster! Tragedy! My masterpiece!","He has murdered my car! You all saw it!"],"Now, we dance! And I lead!","Pardon! I was admiring the view!","Au revoir, my friend!","Magnifique! I applaud!","Of course I won! It was art!","You were lucky! I was elegant!","You park on the racing line? Incredible!","I do not argue with amateurs!")
