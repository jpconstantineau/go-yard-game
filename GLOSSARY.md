# Yardmaster

The player sorts arriving railcars into outbound trains in a switching yard. Each location served by the yard is both an origin and a destination.

## Language

### Trains and locations

**Origin**  
The location from which an **inbound train** arrives at the yard.

**Destination**  
The location a **railcar** is meant to reach. Sending it to the wrong location leaves its destination unchanged.

**Inbound train**  
A group of **railcars** brought to the yard by a **road locomotive** from one **origin**. Its cars can have different **destinations**.

**Road locomotive**  
The engine that shuttles between the yard and one location, dropping off an **inbound train** and collecting the **outbound train** for that location.

**Receiving yard**  
The tracks where **inbound trains** wait in arrival order for sorting.

**Yard locomotive**  
The engine that pushes **railcars** from the **receiving yard** over the **hump**.

**Railcar**  
An individual vehicle with a **destination** that the player must sort. A returning car is the same vehicle on another trip through the yard.

### Sorting

**Hump**  
The raised part of the yard where individual **railcars** start rolling toward the **classification tracks**.

**Switch**  
A junction with two possible paths for a **railcar** rolling down from the **hump**. Its position is locked while any part of the car occupies the junction.

**Classification track**  
A yard track assigned to one **destination** where an **outbound train** is assembled.
_Avoid_ Lane

**Blocked track**  
A **classification track** with too little usable length for the approaching **railcar**. A shorter car may still fit.

**Interlock**  
A restriction that prevents a **switch** from directing a **railcar** into a branch with no available **classification track** for that car.

**Misroute**  
Placement of a **railcar** on a **classification track** assigned to a different **destination**.

**Avoidable misroute**  
A **misroute** when the intended **classification track** has room for the **railcar**.

**Forced misroute**  
A **misroute** because the intended **classification track** has no room for the **railcar**.

**Failure streak**  
The number of **avoidable misroutes** since the last correct assignment or the start of the **run**. A **forced misroute** leaves the count unchanged.

### Departures and progression

**Outbound train**  
The group of **railcars** collected from a **classification track** for the trip to its assigned **destination**.

**Pickup**  
The visit during which a **road locomotive** collects the **railcars** waiting on its assigned **classification track**.

**Round trip**  
The journey of a **road locomotive** from the yard to its home location and back to the yard.

**Reservation**  
Space on a **classification track** set aside for a moving **railcar**. Earlier cars have priority when their routes compete for space.

**Run**  
One continuous game of endless arcade survival, including any play resumed from a save.

**Level**  
A stage within a **run** that lasts for 20 correct assignments by default and sets the number of active **classification tracks** and the arrival cadence.

**Attract mode**  
The arcade presentation between games. A replay of the best **run** plays behind the Yardmaster title, high scores and menu.
