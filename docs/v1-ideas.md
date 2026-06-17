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

#### IDEA 6

background color (brownish) of one event status (see docs/visuals/euck.png) does not fit the design at all.. you can choose a convenient color.

#### IDEA 7

<note>for consistency, I changed "go home", "send home" to "Go Base"</note>

there is a bug around "assıgn", "unassign",""go base": after an event, in the same turn a hero can take a new event (assign), unassign this new event, and "Go Base".. In that same turn "Go Base" is also unassignable (or cancellable)...
<example-scenario>
a hero completed an event...so in the same turn, player can click on "Go Base" first, then click on "cancel" (or "halt", or "stop") so hero will stay in the slot... then still in the same turn, player can assign an event to the same hero...
</example-scenario>