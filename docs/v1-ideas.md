#### IDEA 1
when a hero leaves a slot (event/base), it should start the path from the closest road tile to destination. this costs zero stamina.. since hero is inside the slot, he can exit from any adjecent road tiles (totally 8)..
<example1>
if Hero (H) is assigned to event (E), H should leave the base from of of the "R" tiles not r" tiles..

r r r r r r r
r H b r x x r
r b b R x x r
r r R r r r r
r x x r E E r
r x x r E E r 
r r r r r r r
</example1>

<example3>
H, Z, Y, X are heroes... when event E assigns to hero H, it starts the path from tile Q, but it should start from on of R's..

r r r r r r r
Q H Z r x x r
r Y X R x x r
r r R r r r r
r x x r E E r
r x x r E E r 
r r r r r r r
</example3>

#### IDEA 2
if hero waits inside an event slot after event completion (win/loss) for next turn, hero's stamina fills by config -> increaseStamina.. this does not happen on road tiles.. Hero can not enter empty slots to rest, only happens if hero stays after event...

<example2>
Hero (H) completed an event, now event slot (e) is empty.. if it waits 1 turn in slot, H's stamina fills by increaseStamina..

r r r r r r r
r b b r x x r
r b b R x x r
r r R r r r r
r x x r H e r
r x x r e e r 
r r r r r r r
</example2>

#### IDEA 3

<pre>this may require a lot of effort, elaborate on how engine structure design may change, which files needs to be updated, potential gaps/issues that can occur</pre> 
road tiles are also selectable by user, hero may wait on the road tiles.. hero does not have to finish all steps (speed) or stamina..


#### IDEA 4

1. hero token background color should be same as the initial highest hero prop (will be called as "power prop") bar background in hero panel/card.
2. herocard background color should be lighter version of the power prop.. create a nice look'n'feel balance.

#### IDEA 5

the updated design is as below:

<oldDesign>
<topbar> (row 1)
igimaga tick score missed [end turn button]
</topbar>
<heropanel> (row2)
<hero1/><hero2/><hero3/><hero4/> all heros on the same row
<heropanel>
<eventpanel><gamemap> (row 3) 
-----------------------------------------------------
    igimaga tick score missed [end turn button]
-----------------------------------------------------
    heroCard-1 heroCard-2 heroCard-3 heroCard-4
-----------------------------------------------------
eventpanel   MAP MAP MAP MAP MAP MAP MAP MAP MAP MAP  
eventpanel   MAP MAP MAP MAP MAP MAP MAP MAP MAP MAP 
eventpanel   MAP MAP MAP MAP MAP MAP MAP MAP MAP MAP 
             MAP MAP MAP MAP MAP MAP MAP MAP MAP MAP 
<oldDesign>

<newDesign>
-----------------------------------------------------
    igimaga tick score missed [end turn button]
-----------------------------------------------------
eventpanel   MAP MAP MAP MAP MAP MAP MAP   heroCard-1
eventpanel   MAP MAP MAP MAP MAP MAP MAP   heroCard-2
eventpanel   MAP MAP MAP MAP MAP MAP MAP   heroCard-3 
             MAP MAP MAP MAP MAP MAP MAP   heroCard-4
</newDesign>

#### IDEA 6

background color (brownish) of one event status (see docs/visuals/euck.png) does not fit the design at all.. you can choose a convenient color.

#### IDEA 7

<note>for consistency, I changed "go home", "send home" to "Go Base"</note>

there is a bug around "assıgn", "unassign",""go base": after an event, in the same turn a hero can take a new event (assign), unassign this new event, and "Go Base".. In that same turn "Go Base" is also unassignable (or cancellable)...
<example-scenario>
a hero completed an event...so in the same turn, player can click on "Go Base" first, then click on "cancel" (or "halt", or "stop") so hero will stay in the slot... then still in the same turn, player can assign an event to the same hero...
</example-scenario>

#### IDEA 8

herocard's with should be changed to 1.2 times of current size and below changes should be made... 
<oldSuggestedDesign>
---------------------------------------------
Name      Role      Status      Level
---------------------------------------------
[---------XP---------] [-------Energy-------]
                          Available Points  X
---------------------------------------------
[-----influence------] [------courage-------]
[----intelligence----] [-----perception-----]
---------------------------------------------
[Assign] [Go Base]
---------------------------------------------
</oldSuggestedDesign>

<newSuggestedDesign>
---------------------------------------------
Name      Role      Status      Level
---------------------------------------------
[---------XP---------] [-------Energy-------]
---------------------------------------------
[-----------------influence  29/80----------]
[------------------courage   40/80----------]
[---------------intelligence 30/80----------]
[----------------perception  22/80----------]
---------------------------------------------
[Assign] [Go Base]        Available Points  X
---------------------------------------------
</newSuggestedDesign>

<important>
do not start coding and provide feedback for the following conditions:
-if there are critical/high compexities in the idea
-if effort is high
-if there are gaps/issues in the idea and implementation possibilities
</important>

#### IDEA 9

-"hero skill" should be redesigned with following requirements. only data structures, pools, config will be updated in this phase.. engine logic, ui changes will be done in another "idea".

<requirements>
-each hero can acquire at most "maxSkillCount" skills.. 
-"maxSkillCount" will be introduced in config/index.ts.
-"skill pool" can be introduced pools/index.ts.
-basic skills will be earned automatically if required level reached..
-each hero can take 1 hero skill, 1 team skill.
</requirements>

<skillIdeas>

<basicSkills>

<description>
each hero earns basic skills when they reach the required level. a modal should be displayed to inform player.. player clicks "ok" to continue.
</description>

<items>

1. (basic) refill: refills hero stamina (energy) if depleted, if not when it's depleted (only 1 time). [available at Level 5]

2. (basic) cleanUp: lossStatus penalties removed if exists. if no lossStatus applied at the moment, next time lossStatus wont be applied. [available at level 10]

</items>

</basicSkills>

<heroSkills>

<items>

<description>
this skill should be available when hero reaches Level 8. randomly 3 of the hero skills displayed to player in a modal.. player chooses 1 of 3..
</description>

1. (hero) speedUp: hero speed will be increased by a random number between "minSpeedUp" and "maxSpeedUp" permanently. "minSpeedUp" and "maxSpeedUp" will be introduced in config/index.ts

2. (hero) staminaUp: hero stamina will be increased by a random number between "minStaminaUp" and "maxStaminaUp" permanently. "minStaminaUp" and "maxStaminaUp" will be introduced in config/index.ts

3. (hero) propsUp: hero's all props will be increased by a random number between "minPropsUp" and "maxPropsUp" permanently. "minPropsUp" and "maxPropsUp" will be introduced in config/index.ts

4. (hero) propXUp: one of the hero's props will be increased by a random number between "minPropXUp" and "maxPropXUp" permanently. "propX" represents the name of related hero props.. "minPropXUp" and "maxPropXUp" will be introduced in config/index.ts.. there should be skill for all props.. (in current setup 4: intellegenceUp, influenceUp, courageUp, perceptionUp)

5. (hero) winner: hero wins next N turns 100%. N is a random number between "minWinner" and "maxWinner". hero spends "1.5x stamina" during winner mode (skill).

</items>

</heroSkills>

<teamSkills>

<description>
this skill should be available when hero reaches Level 12. randomly 3 of the team skills displayed to player in a modal.. player chooses 1 of 3.. selected one, removed from the "team skill pool", next hero can acquire one of the remaning team skills.
</description>

<items>

1. (team) goodAsNew: all heroes' stamina refilled, lossStatus removed.. it decreases all heroes' props by a random number between "minGoodAsNewPenalty" and "maxGoodAsNewPenalty". "minGoodAsNewPenalty" and "maxGoodAsNewPenalty" will be introduced in config/index.ts.

2. (team) horsePower: all heroes' stamina will be increased by a random number between "minHorsePowerStamina" and "maxHorsePowerStamina" permanently.. all heroes' speed will be increased by a random number between "minHorsePowerSpeed" and "maxHorsePowerSpeed" permanently.. it decreases all heroes' props by a random number between "minHorsePowerPenalty" and "maxHorsePowerPenalty". "minHorsePowerStamina", "maxHorsePowerStamina", "minHorsePowerSpeed", "maxHorsePowerSpeed", "minHorsePowerPenalty" and "maxHorsePowerPenalty" will be introduced in config/index.ts

3. (team) radarSight: now Radar Chart is visible all times. all heroes can view event requirements approximately. it draws 2 circles: inner circle's radius is min(event requirements), outer circle's radius is max(event requirements)

4. (team) nearMiss: missed events count will be decreased by a random number between "minNearMiss" and "maxNearMiss" permanently. "minNearMiss" and "maxNearMiss" will be introduced in config/index.ts

5. (team) timeWarp: extend all active/open/unassigned events' expiration turns by a random number between "minTimeWarp" and "maxTimeWarp". "minTimeWarp" and "maxTimeWarp" will be introduced in config/index.ts

6. (team) clone: if an event has multi hero slots (in this config 2) a hero can fill 2 hero slots with identical heroprops.. meaning, hero doubles its props and can enter 2-hero events as 1

</items>

<teamSkills>

</skillIdeas>

#### IDEA 10

changes will be made in header items:

a. header updated as below:
------------------------------------------------------------------------
    igimaga  tick  missed  win count / loss count  score [end turn]
------------------------------------------------------------------------

b. tick should be displayed as date (DD MM YYY) where each year contains 13 months, each month contains 42 days, so 1 year is 412 days.. date starts with "24-04-613", each turn 1 day goes by..


#### IDEA 11

1.heroes should have descriptions... heroDescription will be introduc ed via config/index.ts


#### IDEA 12
<pre-notes>

OState stands for OverallState
HP stands for HeroProps array
AP stands for AvailablePoints

</pre-notes>

###### 1. Collapsed (2-Row) HeroCard, (when hero is unselected)

<item1>

if Hero is travelling or working or returning or resting, OState is "busy"
else if (Hero is exhausted) OState is "tired"
else if in base, full stamina, no lossStatuss OState is "ready"
else if not in base [Go Base] or [Cancel] button
else "idle"
</item1>


<item2>

HP[x] component is square, background color is HP[x] bar's vackground color. text color is same. There are HP.length (in current config 4) HP[x] components..

</item2>

<item3>

HP[0]: in current config, it should display influence.value
HP[1]: in current config, it should display courage.value
HP[2]: in current config, it should display intelligence.value
HP[3]: in current config, it should display perception.value

</item3>

<item4>

AP component is square or circle
AP: unused props points (availabe points)
if AP is bigger than 0, it becomes flashy (text is bold and/or add colored border and/or background is an icon like "star" or "circle") 

</item4>

<closedDesign>

--------------------------------------------------
Name  OState  HP[0] HP[1] HP[2] HP[3] [AP]   Level
--------------------------------------------------
[----------XP----------]  [--------Energy--------]
--------------------------------------------------

</closedDesign>

###### 2. Open HeroCard, full details, (when hero is selected)
<newType>
HeroDescription: each hero has a 1 sentence description (string). it can be max 2 lines in HeroCard. "HeroDescriptionText" will be introduced in config/index.ts.. It can be a member of "HeroRole"
</newType>

<item1>
HeroLocation presents hero's position on the map.. it presents a string, no need for a type or enum..
if hero is in the base, HeroLocation is "Base"
else if hero is in an event HeroLocation is [Event.name]
else if emtpy event slot, HeroLocation is "Unknown"
else HeroLocation is "On the Road"
</item1>

<item2>
HeroSkill stores name of the skill, if it exists there is a text:
HeroSkill[0]: if not used "Energy" if used, blank (null)
HeroSkill[1]: if not used "Immune", if used blank (null)
HeroSkill[2]: HeroSkill name
HeroSkill[3]: TeamSkill name
</item2>


<openDesign>
---------------------------------------------------
Name    OState      Level
---------------------------------------------------
[---------XP---------] [-------Energy-------]
---------------------------------------------------
HeroSkill[0] HeroSkill[1] HeroSkill[2] HeroSkill[3]
---------------------------------------------------
Action: HeroStatus        Mood: LossStatus
Location: HeroLocation      Speed: HeroSpeed
---------------------------------------------------
[---------------influence  29/80---------------] +
[----------------courage   40/80---------------] +
[-------------intelligence 30/80---------------] +
[--------------perception  22/80---------------] +
---------------------------------------------------
                                Available Points  
---------------------------------------------------
Role    Hero Description
        Hero Description
---------------------------------------------------
</openDesign>

<implementationDetails>
-HeroPanel has only 1 open Card, pervious hero will be closed when another hero is selected.
</implementationDetails>

#### IDEA 13

1. when "go base" is clicked on EventCard or HeroCard, both should have same status "Go home" or "Cancel".

2. Base placement changes on each new game randomly among event slots..