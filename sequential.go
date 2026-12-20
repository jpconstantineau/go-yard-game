package main

// Each higher bit of the reserved track chooses a branch of the switch tree.
func (c Rolling) switchAt(row int) int {
	return ((16 + c.Reserved) >> (4 - row)) - 1
}

type decision struct {
	car       *Rolling
	row, node int
}

// Walk only the unpassed portion of each reserved route. Release order gives
// the leading car exclusive control until it has cleared a shared turnout.
func (y *Yard) decisions() []decision {
	var taken [15]bool
	var choices []decision
	for j := range y.Moving {
		c := &y.Moving[j]
		for row := c.Row; row < 4; row++ {
			node := c.switchAt(row)
			if taken[node] {
				break
			}
			taken[node] = true
			if y.Locked[node] {
				continue
			}
			// A switch may be open to shorter cars only. The current
			// reservation already guarantees space on one side.
			other := 2*node + 2
			if c.Reserved&(8>>row) != 0 {
				other--
			}
			if y.route(other, c.Length) < 0 {
				continue
			}
			choices = append(choices, decision{c, row, node})
		}
	}
	return choices
}

func (y *Yard) focusNext() {
	next, soon := -1, int(^uint(0)>>1)
	for _, d := range y.decisions() {
		if y.ManualCar == d.car.ID && y.Focus == d.node {
			return // keep a browsed switch selected until it is set or passed
		}
		if d.row < d.car.Planned || (d.row == d.car.Row && d.car.Acknowledged) {
			continue
		}
		if tick := d.car.crossing(d.row); tick < soon {
			next, soon = d.node, tick
		}
	}
	y.Focus, y.ManualCar = next, 0
}

// Navigate within one car's route, including switches already set in advance.
// Up can reopen the last choice after the entire route has been planned.
func (y *Yard) navigate(delta int) bool {
	if delta != -1 && delta != 1 {
		return false
	}
	choices := y.decisions()
	for i, d := range choices {
		if d.node != y.Focus {
			continue
		}
		j := i + delta
		if j < 0 || j >= len(choices) || choices[j].car != d.car {
			return false
		}
		y.Focus, y.ManualCar = choices[j].node, d.car.ID
		return true
	}
	if y.Focus < 0 && delta < 0 && len(choices) > 0 {
		last := choices[len(choices)-1]
		y.Focus, y.ManualCar = last.node, last.car.ID
		return true
	}
	return false
}

func (y *Yard) advancePlan(a Action, previous []Rolling) {
	y.ManualCar = 0
	for j, old := range previous {
		c := &y.Moving[j]
		for row := old.Row; row < 4; row++ {
			if old.switchAt(row) == a.Switch && a.Sequential {
				c.Planned = row + 1
				c.Acknowledged = false
				// A following car has not answered this shared switch.
				a.Sequential = false
			} else if old.Reserved&(8>>row) != c.Reserved&(8>>row) {
				c.Planned = min(c.Planned, row)
				break
			}
		}
	}
}
