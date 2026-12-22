package main

import (
	"bytes"
	"encoding/json"
	"slices"
	"testing"
)

func testYard(t *testing.T) *Yard {
	r, err := readRules("")
	if err != nil {
		t.Fatal(err)
	}
	return newYard(r, 100, true)
}
func TestLaunchWindow(t *testing.T) {
	for level, ticks := range map[int]int{1: 70, 2: 65, 6: 45, 10: 25, 16: 22} {
		y := newYard(testYard(t).Rules, 42, false)
		y.Level = level
		y.step()
		c := y.Moving[0]
		if c.crossing(0)-c.Start != ticks || y.Next-c.Start != y.interval() {
			t.Fatalf("level %d has wrong timing: %+v", level, c)
		}
		for range ticks - 1 {
			y.step()
		}
		if y.Moving[0].Row != 0 || !y.input(Action{Switch: 0, Right: true}) {
			t.Fatal("first switch closed early")
		}
		y.step()
		if y.Moving[0].Node != 2 || !y.Locked[0] {
			t.Fatal("first switch did not commit")
		}
		if level == 1 && (c.crossing(1)-c.crossing(0) != 32 || c.Duration != 205) {
			t.Fatal("lost time downstream")
		}
	}
	y := newYard(testYard(t).Rules, 1, false)
	y.Rules.FirstSwitchSeconds = 0 // original recording
	y.step()
	if c := y.Moving[0]; c.Duration != 160 || c.crossing(0)-c.Start != 25 {
		t.Fatal("legacy timing changed")
	}
}
func TestReturnAndScoring(t *testing.T) {
	y := testYard(t)
	c := y.car(0)
	y.Tracks[1].Reserved = c.Length
	y.couple(Rolling{Car: c, Reserved: 1})
	if y.Streak != 1 || y.Score != -25 {
		t.Fatal(y.Streak, y.Score)
	}
	y.Rules.Intervals = []float64{4}
	y.Rules.Active = []int{4}
	y.visit(1)
	if y.Tracks[1].Due != 180*hz || !slices.Contains(y.Tracks[1].Returns, c) {
		t.Fatal("return missing")
	}
	y.Tick = 180*hz - 1
	y.step()
	if !slices.ContainsFunc(y.Trains, func(tr Train) bool {
		return tr.Origin == 1 && slices.Contains(tr.Cars, c)
	}) {
		t.Fatal("wrong return manifest")
	}
	if len(y.Tracks[1].Returns) > 0 {
		t.Fatal("car duplicated")
	}
}
func TestGameOverAndForced(t *testing.T) {
	y := testYard(t)
	for i := range 4 {
		c := y.car(0)
		y.Tracks[1].Reserved = c.Length
		y.couple(Rolling{Car: c, Reserved: 1, Forced: i == 2})
		if y.Over != (i == 3) {
			t.Fatalf("over on %d", i)
		}
	}
	if y.Score != -85 || y.Streak != 3 {
		t.Fatal(y.Score, y.Streak)
	}
}
func TestReservations(t *testing.T) {
	y := testYard(t)
	for i := range y.Tracks {
		y.Tracks[i].Used = y.Rules.Capacity
	}
	a := y.car(0)
	b := a
	b.ID++
	y.Trains = []Train{{0, []Car{a, b}}}
	y.Tracks[0].Used -= a.Length
	y.release()
	y.release()
	if len(y.Moving) != 1 {
		t.Fatal("unsafe release")
	}
	y.Tracks[1].Used -= b.Length
	y.release()
	if len(y.Moving) != 2 || y.Moving[0].Reserved != 0 || y.Moving[1].Reserved != 1 {
		t.Fatal(y.Moving)
	}
	for range 4 {
		y.cross(0)
		y.cross(1)
	}
	if !y.Moving[1].Forced {
		t.Fatal("miss must be forced")
	}
}

// A sequential player can set the highlighted switch before the car reaches
// the preceding one. Choose the branch for the highlighted row and car.
func planNextSwitch(y *Yard) {
	if y.Focus < 0 {
		return
	}
	for _, c := range y.Moving {
		if c.ID != y.FocusCar {
			continue
		}
		for row := c.Row; row < 4; row++ {
			if c.switchAt(row) == y.Focus {
				y.input(Action{Switch: y.Focus, Sequential: true, CarID: y.FocusCar, Right: c.Dest&(8>>row) != 0})
				return
			}
		}
	}
}

func TestLongShift(t *testing.T) {
	y := testYard(t)
	for i := range 50000 {
		planNextSwitch(y)
		y.step()
		for _, tr := range y.Tracks {
			if tr.Reserved < 0 || tr.Reserved+tr.Used > y.Rules.Capacity {
				t.Fatal(i, tr)
			}
		}
		if y.Over {
			t.Fatalf("ended at %d with %d correct", i, y.Sorted)
		}
	}
	if y.Level <= 16 || y.Arrivals < 30 {
		t.Fatal(y.Level, y.Arrivals)
	}
}

func TestDepartureLoads(t *testing.T) {
	for _, level := range []int{1, 6, 10, 16} {
		r := testYard(t).Rules
		r.LevelSize = 100000
		r.Active = []int{r.Active[min(level, 10)-1]}
		y := newYard(r, 42, false)
		y.Level = level
		loads, samples, held := 0, 0, 0
		for range 3 * 3600 * hz {
			planNextSwitch(y)
			y.step()
			if y.Over {
				t.Fatalf("level %d ended at %d", level, y.Tick)
			}
			if y.Tick < 1800*hz {
				continue
			}
			if y.Next < y.Tick {
				held++
			}
			for _, tr := range y.Tracks {
				if tr.LastVisit == y.Tick {
					loads += len(tr.Departed)
					samples++
				}
			}
		}
		avg := float64(loads) / float64(samples)
		t.Logf("Level %d: %.1f cars/pickup, %d pickups, %.1f%% held", level, avg, samples, float64(held)*100/(9000*hz))
		if samples == 0 || avg < 9 || avg > 20 {
			t.Errorf("unexpected departure loads for level %d", level)
		}
	}
}
func TestSaveResumeAndReplay(t *testing.T) {
	dir := t.TempDir()
	g, err := openGame(dir)
	if err != nil {
		t.Fatal(err)
	}
	if err = g.command("new", ""); err != nil {
		t.Fatal(err)
	}
	g.countdown = 0
	for range 50 {
		g.yard.step()
	}
	if err = g.command("switch:5", ""); err != nil {
		t.Fatal(err)
	}
	original, _ := json.Marshal(g.yard)
	g.close()
	g, err = openGame(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer g.close()
	if err = g.command("new", ""); err == nil {
		t.Fatal("overwrote game")
	}
	if err = g.command("resume", ""); err != nil {
		t.Fatal(err)
	}
	restored, _ := json.Marshal(g.yard)
	if !bytes.Equal(original, restored) {
		t.Fatal("state differs")
	}
	for range 20000 {
		if g.yard.Over {
			break
		}
		g.yard.step()
	}
	if !g.yard.Over {
		t.Fatal("did not finish")
	}
	if err = g.save(); err != nil {
		t.Fatal(err)
	}
	if len(g.scores) != 1 || g.saved {
		t.Fatal("incorrect leaderboard")
	}
	finished, _ := json.Marshal(g.yard)
	ticks := g.yard.Tick
	g.attract()
	for range ticks {
		g.tickDemo()
	}
	replay, _ := json.Marshal(g.yard)
	if !bytes.Equal(finished, replay) {
		t.Fatal("incorrect replay")
	}
}

func TestLevelAndCleanFullBonus(t *testing.T) {
	y := testYard(t)
	y.Progress = 19
	c := y.car(0)
	y.Tracks[0].Reserved = c.Length
	y.couple(Rolling{Car: c, Reserved: 0})
	if !y.Checkpoint || y.Level != 12 || y.Progress != 0 || y.Score != 110 {
		t.Fatal("incorrect level transition")
	}
	y.Checkpoint = false
	y.Tracks[0].Used = y.Rules.Capacity
	y.visit(0)
	if !y.Checkpoint || y.Score != 110+12*400 {
		t.Fatal("wrong full award", y.Score)
	}
}

func TestLeaderboardAndSettings(t *testing.T) {
	dir := t.TempDir()
	g, err := openGame(dir)
	if err != nil {
		t.Fatal(err)
	}
	prefs := "{\"seq\":true}"
	if err = g.SetSettings(prefs); err != nil {
		t.Fatal(err)
	}
	for i := range 12 {
		if err = g.command("profile", []string{"A", "B"}[i%2]); err != nil {
			t.Fatal(err)
		}
		if err = g.command("new", ""); err != nil {
			t.Fatal(err)
		}
		g.yard.Over = true
		g.yard.Score = i
		if err = g.save(); err != nil {
			t.Fatal(err)
		}
		g.attract()
	}
	g.close()
	g, err = openGame(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer g.close()
	if got, e := g.Settings(); e != nil || got != prefs {
		t.Fatal("lost preferences")
	}
	if len(g.scores) != 10 || g.scores[0].Name != "B" || g.scores[1].Name != "A" || g.scores[9].Score != 2 {
		t.Fatal(g.scores)
	}
}
