package main

import "slices"

// Each higher bit of the reserved track chooses a branch of the switch tree.
func (c Rolling) switchAt(row int) int {
	return ((16 + c.Reserved) >> (4 - row)) - 1
}

type routePlan struct {
	carID int
	nodes []int
	focus int
}

// Work in release order. A busy turnout can still take an advance decision
// for a following car. Only a lack of space removes a choice altogether.
func (y *Yard) decisions() routePlan {
	last := routePlan{focus: -1}
	// Once control passes to another car, a departure freeing up space
	// behind the cursor must not reopen an earlier car's route.
	first := slices.IndexFunc(y.Moving, func(c Rolling) bool { return c.ID == y.FocusCar })
	for j := max(0, first); j < len(y.Moving); j++ {
		c := &y.Moving[j]
		plan := routePlan{carID: c.ID, focus: -1}
		for row := c.Row; row < 4; row++ {
			node := c.switchAt(row)
			// A switch may be open to shorter cars only. The current
			// reservation already guarantees space on one side.
			other := 2*node + 2
			if c.Reserved&(8>>row) != 0 {
				other--
			}
			if y.route(other, c.Length) < 0 {
				continue
			}
			plan.nodes = append(plan.nodes, node)
			if y.ManualCar == c.ID && y.Focus == node {
				plan.focus = node
			} else if plan.focus < 0 && !c.Answered[row] && !(row == c.Row && c.Acknowledged) {
				plan.focus = node
			}
		}
		if plan.focus >= 0 {
			return plan
		}
		if len(plan.nodes) > 0 {
			last = plan // Up can revisit the last completed route.
		}
	}
	return last
}

// Plan only the selected car. A switch may still be lined up for an earlier
// car, so use this car's reservation to decide whether its route changes.
func (y *Yard) planSwitch(a Action) bool {
	if y.Over || a.Switch < 0 || a.Switch != y.Focus || a.CarID != y.FocusCar {
		return false
	}
	for i := range y.Moving {
		c := &y.Moving[i]
		if c.ID != a.CarID {
			continue
		}
		for row := c.Row; row < 4; row++ {
			if c.switchAt(row) != a.Switch {
				continue
			}
			if (c.Reserved&(8>>row) != 0) != a.Right {
				branch := 2*a.Switch + 1
				if a.Right {
					branch++
				}
				dest := y.route(branch, c.Length)
				if dest < 0 {
					return false
				}
				y.Tracks[c.Reserved].Reserved -= c.Length
				y.Tracks[dest].Reserved += c.Length
				c.Reserved = dest
				clear(c.Answered[row:])
				y.sound("switch")
			}
			c.Answered[row] = true
			c.Acknowledged = false
			y.ManualCar = 0
			y.refresh()
			return true
		}
	}
	return false
}

func (y *Yard) focusNext() {
	plan := y.decisions()
	// A full destination can remove the last choice. Once control has
	// passed on, a pickup cannot make that diversion avoidable again.
	if plan.carID != 0 && plan.carID != y.FocusCar {
		for i := range y.Moving {
			c := &y.Moving[i]
			if c.ID == plan.carID {
				break
			}
			if c.ID == y.FocusCar && !c.Diverted && c.Reserved != c.Dest && slices.Contains(c.Answered[:], true) {
				c.Forced = !y.fits(c.Dest, c.Length)
			}
		}
	}
	if y.ManualCar != plan.carID || y.Focus != plan.focus {
		y.ManualCar = 0
	}
	y.Focus, y.FocusCar = plan.focus, plan.carID
}

// Navigate within one car's route, including switches already set in advance.
// Up can reopen the last choice after the entire route has been planned.
func (y *Yard) navigate(delta int) bool {
	if delta != -1 && delta != 1 {
		return false
	}
	plan := y.decisions()
	for i, node := range plan.nodes {
		if node != y.Focus {
			continue
		}
		j := i + delta
		if j < 0 || j >= len(plan.nodes) {
			return false
		}
		y.Focus, y.ManualCar = plan.nodes[j], plan.carID
		return true
	}
	if y.Focus < 0 && delta < 0 && len(plan.nodes) > 0 {
		y.Focus, y.ManualCar = plan.nodes[len(plan.nodes)-1], plan.carID
		return true
	}
	return false
}

func (y *Yard) advancePlan(a Action, previous []Rolling) {
	y.ManualCar = 0
	for j, old := range previous {
		c := &y.Moving[j]
		for row := old.Row; row < 4; row++ {
			changed := old.Reserved&(8>>row) != c.Reserved&(8>>row)
			if changed {
				clear(c.Answered[row:])
			}
			if old.switchAt(row) == a.Switch && a.Sequential {
				c.Answered[row] = true
				c.Acknowledged = false
				// A following car has not answered this shared switch.
				a.Sequential = false
			}
			if changed {
				break
			}
		}
	}
}
