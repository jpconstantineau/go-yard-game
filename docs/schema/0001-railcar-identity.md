# Railcar identity across return trips

A misrouted railcar comes back on an inbound train from the location it actually visited. Keep its identity and intended destination separate from the train carrying it so that a second trip preserves the same car and the player can recognize it.

## Required relationships

| Record | Field | Type | Meaning |
| --- | --- | --- | --- |
| Railcar | `car_id` | INTEGER | Identifies the same car across all sorting attempts in a game. |
| Railcar | `destination_id` | INTEGER | References the intended location. A misroute never changes this value. |
| Classification track | `destination_id` | INTEGER | References the location served by the track. |
| Road locomotive | `home_location_id` | INTEGER | References the origin of its inbound trip and destination of its outbound trip. The yard locomotive stays in the yard and has no home route. |

Each field is required. All location references use the same set of locations. The field names and SQLite types are proposed for the first implementation.

## Length and availability

The proposed unit is a whole centimetre. Use the same unit for cars and tracks so that two successive placements cannot disagree about an exact fit.

| Record | Required field | SQLite type | Constraint |
| --- | --- | --- | --- |
| Railcar | `length_cm` | INTEGER | Positive occupied length including coupling allowance. Stays constant on return trips. |
| Classification track | `usable_length_cm` | INTEGER | Positive length available for cars, excluding the road locomotive. |

A car fits if its length is at most the remaining usable length. For example, with 1,500 cm left, a 1,500 cm car fits and a 1,501 cm car does not. A single full flag cannot describe availability for different car lengths.

## Optional cargo information

Reserve a nullable text field `hazard_class` on the railcar for future cargo segregation. Leave it unset when no classification is recorded. The initial game applies no segregation rules.

## Example

Car 37 is bound for Regina but joins the outbound train to Moose Jaw. When the Moose Jaw locomotive brings it back, the inbound origin is Moose Jaw. Car 37 still belongs on the Regina track. A second misroute must preserve that identity again.
