package main

import (
	_ "embed"
	"encoding/json"
	"errors"
	"math"
	"os"
	"slices"
)

const hz = 20

//go:embed rules.json
var defaults []byte

type Rules struct {
	Cities, Codes, Names                                                            []string
	OneWay, Order, Active, Lengths                                                  []int
	Intervals                                                                       []float64
	FirstSwitchSeconds                                                              float64
	Capacity, LevelSize, StrikeLimit, Correct, Miss, Forced, Departure, Clean, Full int
	CycleSeconds, WeatherSeconds                                                    int
}

func readRules(path string) (Rules, error) {
	var r Rules
	data, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		data = defaults
	} else if err != nil {
		return r, err
	}
	if err = json.Unmarshal(data, &r); err != nil {
		return r, err
	}
	if len(r.Cities) != 16 || len(r.Codes) != 16 || len(r.Order) != 16 || len(r.OneWay) != 16 || len(r.Active) == 0 || len(r.Intervals) == 0 || len(r.Lengths) != 6 || len(r.Names) != 6 || r.LevelSize < 1 || r.StrikeLimit < 1 || r.WeatherSeconds < 1 || r.CycleSeconds < 1 || slices.Min(r.OneWay) < 1 || slices.Min(r.Lengths) < 1 || slices.Max(r.Lengths) > r.Capacity || slices.Min(r.Intervals) < 1 || slices.Min(r.Active) < 2 || slices.Max(r.Active) > 16 || !slices.IsSorted(r.Active) {
		return r, errors.New("invalid yard rules")
	}
	if r.FirstSwitchSeconds < 0 || r.FirstSwitchSeconds > 8 {
		return r, errors.New("first switch time must be between 0 and 8 seconds")
	}
	for i := range 16 {
		if !slices.Contains(r.Order, i) {
			return r, errors.New("track order must contain each track once")
		}
	}
	return r, nil
}

type Car struct {
	ID, Dest, Kind, Length int
	Hazard                 string `json:",omitempty"`
}
type Rolling struct {
	Car
	Start, Duration, Row, Node, Reserved int
	ExtraApproach                        int
	Answered                             [4]bool
	Planned                              int `json:",omitempty"` // earlier saves recorded a contiguous prefix
	Path                                 []int
	Diverted, Forced, Acknowledged       bool
}
type Track struct {
	Active                         bool
	Cars                           []Car
	Used, Reserved, Due, LastVisit int
	Returns, Departed              []Car
}
type Train struct {
	Origin int
	Cars   []Car
}
type Action struct {
	Tick, Switch      int
	Right, Sequential bool
	Move              int `json:",omitempty"`
	CarID             int `json:",omitempty"`
}
type Yard struct {
	Rules                                                            Rules
	Seed                                                             uint32
	Tick, Level, Progress, Score, Streak, Serial, Next, Focus, Surge int
	IndividualFocus, ManualCar, FocusCar                             int
	LastRelease                                                      int
	scheduledOnly                                                    bool // playback before extra trains were introduced
	Tracks                                                           []Track
	Trains                                                           []Train
	Moving                                                           []Rolling
	Right, Locked                                                    []bool
	Last                                                             string
	LastAt, Arrivals, Departures, ForcedCount, Mistakes, Sorted      int
	Over                                                             bool
	Checkpoint                                                       bool     `json:"-"`
	Sounds                                                           []string `json:"-"`
}

func (y *Yard) random(n int) int {
	y.Seed = y.Seed*1664525 + 1013904223
	return int((uint64(y.Seed) * uint64(n)) >> 32)
}
func (y *Yard) car(dest int) Car {
	y.Serial++
	k := y.random(len(y.Rules.Lengths))
	return Car{ID: y.Serial, Kind: k, Dest: dest, Length: y.Rules.Lengths[k]}
}
func (y *Yard) count() int { return y.Rules.Active[min(y.Level, len(y.Rules.Active))-1] }
func (y *Yard) interval() int {
	return int(hz * y.Rules.Intervals[min(y.Level, len(y.Rules.Intervals))-1])
}
func (y *Yard) activate() {
	for pos, t := range y.Rules.Order[:y.count()] {
		tr := &y.Tracks[t]
		if tr.Active {
			continue
		}
		tr.Active = true
		tr.Due = y.Tick + hz*(29+pos*31)
		tr.LastVisit = -1000
	}
}
func newYard(r Rules, seed uint32, demo bool) *Yard {
	y := &Yard{Rules: r, Seed: seed, Level: 1, Tracks: make([]Track, 16), Moving: []Rolling{}, Right: make([]bool, 15), Locked: make([]bool, 15), Next: 1, Focus: -1, Surge: -1}
	if demo {
		y.Level = 11
	}
	y.activate()
	for i := range y.Tracks {
		t := &y.Tracks[i]
		if !t.Active {
			continue
		}
		n := 4 + y.random(5)
		if demo {
			n += y.random(10)
		}
		for range n {
			c := y.car(i)
			if t.Used+c.Length > r.Capacity {
				break
			}
			t.Cars = append(t.Cars, c)
			t.Used += c.Length
		}
	}
	y.arrive(r.Order[0], 7, nil)
	y.arrive(r.Order[1], 7, nil)
	y.refresh()
	return y
}

func (y *Yard) arrive(origin, n int, returning []Car) {
	cars := slices.Clone(returning)
	for range n {
		d := y.Rules.Order[y.random(y.count())]
		if y.Surge >= 0 && y.random(4) == 0 {
			d = y.Surge
		}
		if d == origin {
			d = y.Rules.Order[y.random(y.count())]
		}
		cars = append(cars, y.car(d))
	}
	y.Trains = append(y.Trains, Train{origin, cars})
}

// When the receiving yard is empty, report the next arrival tick and how
// many fresh cars to dispatch. A scheduled train needs no extra cars.
func (y *Yard) nextTrain() (tick, extraCars int) {
	if len(y.Trains) > 0 {
		return 0, 0
	}
	due := math.MaxInt
	for _, t := range y.Tracks {
		if t.Active {
			due = min(due, t.Due)
		}
	}
	// Start counting when the last queued car launches, even if it's still
	// rolling. Recheck the lookahead on resuming a long-idle older save.
	check := max(y.LastRelease+10*hz, y.Tick)
	if y.scheduledOnly || due <= check+10*hz {
		return due, 0
	}
	// Supply just enough releases to reach the pickup, up to a normal
	// inbound train's maximum size. The first car can launch on arrival.
	return check, min(24, 1+(due-check-1)/y.interval())
}

func (y *Yard) message(s string) { y.Last = s; y.LastAt = y.Tick }
func (y *Yard) sound(s string)   { y.Sounds = append(y.Sounds, s) }
func (y *Yard) visit(i int) {
	t := &y.Tracks[i]
	// One leg out, one leg's worth of sorting, and one leg back.
	trip := y.roundTrip(i)
	// Keep traffic supplied as the number of open routes and the release rate change.
	queued := 0
	for _, train := range y.Trains {
		queued += len(train.Cars)
	}
	target := trip / (y.interval() * y.count())
	n := max(1, min(24, target+(24-queued)/3))
	y.arrive(i, n, t.Returns)
	t.Returns = nil
	y.Arrivals++
	t.LastVisit = y.Tick
	t.Due = y.Tick + trip
	t.Departed = t.Cars
	correct := 0
	for _, c := range t.Cars {
		if c.Dest == i {
			correct++
		} else {
			t.Returns = append(t.Returns, c)
		}
	}
	points := 0
	if correct > 0 {
		points = y.Rules.Departure
		if correct == len(t.Cars) {
			points += y.Rules.Clean
			if y.Rules.Capacity-t.Used < slices.Min(y.Rules.Lengths) {
				points += y.Rules.Full
			}
		}
	}
	y.Score += points * y.Level
	t.Cars = nil
	t.Used = 0
	y.Departures++
	y.message(y.Rules.Codes[i] + " departed")
	y.sound("horn")
	y.Checkpoint = true
}

func (y *Yard) fits(i, length int) bool {
	t := &y.Tracks[i]
	return t.Active && t.Used+t.Reserved+length <= y.Rules.Capacity
}

// A node is numbered in breadth-first order, with track leaves at 15..30.
func (y *Yard) route(node, length int) int {
	if node >= 15 {
		if y.fits(node-15, length) {
			return node - 15
		}
		return -1
	}
	first := 2*node + 1
	if y.Right[node] {
		first++
	}
	if dest := y.route(first, length); dest >= 0 {
		return dest
	}
	return y.route(4*node+3-first, length)
}
func (y *Yard) release() {
	if len(y.Trains) == 0 {
		return
	}
	tr := &y.Trains[0]
	c := tr.Cars[0]
	dest := y.route(0, c.Length)
	if dest < 0 {
		return
	}
	tr.Cars = tr.Cars[1:]
	if len(tr.Cars) == 0 {
		y.Trains = y.Trains[1:]
	}
	duration := 8*hz - min(hz, max(0, y.Level-10)*hz/6)
	// Add time only before the first turnout. Keep each car's timing fixed
	// even when an earlier car levels up while this one is still rolling.
	first := int(y.Rules.FirstSwitchSeconds*hz) - (y.Level-1)*hz/4
	extra := max(0, min(first, y.interval()-9)-duration*16/100)
	y.Moving = append(y.Moving, Rolling{Car: c, Start: y.Tick, Duration: duration + extra, ExtraApproach: extra, Reserved: dest, Path: []int{}})
	y.Tracks[dest].Reserved += c.Length
	y.LastRelease = y.Tick
	y.Next = y.Tick + y.interval()
	y.sound("release")
}

func (c Rolling) crossing(row int) int {
	return c.Start + c.ExtraApproach + (c.Duration-c.ExtraApproach)*(16+row*20)/100
}
func (y *Yard) refresh() {
	y.IndividualFocus = -1
	soon := int(^uint(0) >> 1)
	var claimed [15]bool
	clear(y.Locked)
	for i := range y.Locked {
		length := slices.Min(y.Rules.Lengths)
		l, r := y.route(i*2+1, length), y.route(i*2+2, length)
		if l < 0 || r < 0 {
			y.Locked[i] = true
			if l >= 0 || r >= 0 {
				y.Right[i] = l < 0
			}
		}
	}
	for _, c := range y.Moving {
		if c.Row > 0 && y.Tick-c.crossing(c.Row-1) < 9 {
			node := c.Path[c.Row-1]
			y.Locked[node], claimed[node] = true, true
			y.Right[node] = c.Reserved&(8>>(c.Row-1)) != 0
		}
		if c.Row >= 4 {
			continue
		}
		// Only the first car approaching a turnout can move it. Queued
		// choices take effect as soon as that car clears the points.
		busy := claimed[c.Node]
		for row := c.Row; row < 4; row++ {
			node := c.switchAt(row)
			if !claimed[node] && c.Answered[row] {
				y.Right[node] = c.Reserved&(8>>row) != 0
			}
			claimed[node] = true
		}
		if busy {
			continue
		}
		y.Tracks[c.Reserved].Reserved -= c.Length
		l, r := y.route(c.Node*2+1, c.Length), y.route(c.Node*2+2, c.Length)
		y.Tracks[c.Reserved].Reserved += c.Length
		y.Locked[c.Node] = false
		if l < 0 || r < 0 {
			y.Locked[c.Node] = true
		}
		y.Right[c.Node] = c.Reserved&(8>>c.Row) != 0
		if !y.Locked[c.Node] && c.crossing(c.Row) < soon {
			y.IndividualFocus = c.Node
			soon = c.crossing(c.Row)
		}
	}
	y.focusNext()
}

// Reassign in release order. Reject a change if it would strand another car.
func (y *Yard) reserve() bool {
	for i := range y.Tracks {
		y.Tracks[i].Reserved = 0
	}
	for i := range y.Moving {
		c := &y.Moving[i]
		d := y.route(c.Node, c.Length)
		if d < 0 {
			return false
		}
		y.Tracks[d].Reserved += c.Length
		c.Reserved = d
	}
	return true
}
func (y *Yard) input(a Action) bool {
	if a.Move != 0 {
		return !y.Over && y.navigate(a.Move)
	}
	// Older recordings operated the physical switch for every car.
	if a.Sequential && a.CarID != 0 {
		return y.planSwitch(a)
	}
	i := a.Switch
	if i < 0 || i >= 15 || y.Locked[i] || y.Over {
		return false
	}
	old := y.Right[i]
	previous := slices.Clone(y.Moving)
	y.Right[i] = a.Right
	if !y.reserve() {
		y.Right[i] = old
		y.Moving = previous
		for j := range y.Tracks {
			y.Tracks[j].Reserved = 0
		}
		for _, c := range previous {
			y.Tracks[c.Reserved].Reserved += c.Length
		}
		return false
	}
	y.advancePlan(a, previous)
	if old != a.Right {
		y.sound("switch")
	}
	y.refresh()
	return true
}
func (y *Yard) cross(index int) {
	c := &y.Moving[index]
	bit := 1 << (3 - c.Row)
	right := c.Reserved&bit != 0
	y.Right[c.Node] = right
	if !c.Diverted && right != (c.Dest&bit != 0) {
		c.Diverted = true
		used := y.Tracks[c.Dest].Used
		for _, earlier := range y.Moving[:index] {
			if earlier.Reserved == c.Dest {
				used += earlier.Length
			}
		}
		c.Forced = c.Forced || used+c.Length > y.Rules.Capacity
	}
	c.Path = append(c.Path, c.Node)
	c.Node = 2*c.Node + 1
	if right {
		c.Node++
	}
	c.Row++
	c.Acknowledged = false
	y.sound("wheel")
}
func (y *Yard) couple(c Rolling) {
	t := &y.Tracks[c.Reserved]
	t.Reserved -= c.Length
	t.Used += c.Length
	t.Cars = append(t.Cars, c.Car)
	y.sound("couple")
	if c.Dest == c.Reserved {
		y.Sorted++
		y.Progress++
		y.Streak = 0
		y.Score += y.Rules.Correct * y.Level
		y.message(y.Rules.Codes[c.Dest] + " sorted")
		if y.Progress >= y.Rules.LevelSize {
			y.Progress = 0
			y.Level++
			y.activate()
			y.Checkpoint = true
			y.message("Level up")
			y.sound("level")
		}
	} else {
		y.sound("alert")
		if c.Forced {
			y.Score -= y.Rules.Forced
			y.ForcedCount++
			y.message("Forced diversion")
		} else {
			y.Score -= y.Rules.Miss
			y.Streak++
			y.Mistakes++
			y.message("Misroute to " + y.Rules.Codes[c.Reserved])
			if y.Streak >= y.Rules.StrikeLimit {
				y.Over = true
				y.Checkpoint = true
			}
		}
	}
}
func (y *Yard) step() {
	if y.Over {
		return
	}
	y.Tick++
	if y.Level >= 4 && y.Tick%(45*hz) == 0 {
		y.Surge = -1
		if y.random(3) > 0 {
			y.Surge = y.Rules.Order[y.random(y.count())]
		}
	}
	for i, t := range y.Tracks {
		if t.Active && y.Tick >= t.Due {
			y.visit(i)
		}
	}
	if tick, cars := y.nextTrain(); cars > 0 && y.Tick >= tick {
		origin := y.Rules.Order[y.random(y.count())]
		y.arrive(origin, cars, nil)
		y.Arrivals++
		y.Checkpoint = true
		y.message("Extra train from " + y.Rules.Codes[origin])
		y.sound("horn")
	}
	if y.Tick >= y.Next {
		y.release()
	}
	for j, c := range y.Moving {
		if c.Row < 4 && y.Tick >= c.crossing(c.Row) {
			y.cross(j)
		}
	}
	if len(y.Moving) > 0 && y.Tick >= y.Moving[0].Start+y.Moving[0].Duration {
		y.couple(y.Moving[0])
		y.Moving = y.Moving[1:]
	}
	y.refresh()
}

// Keep the three equal legs and relative route distances. On a larger board
// lengthen new trips so the release stream can fill more destinations.
func (y *Yard) roundTrip(i int) int {
	scale := max(1.0, float64(y.count()*y.interval())/(18*hz))
	return 3 * int(float64(y.Rules.OneWay[i]*hz)*scale)
}
