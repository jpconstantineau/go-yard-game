package main

import (
	"bytes"
	"encoding/json"
	"slices"
	"testing"
)

func TestSequentialRouteBeforeFirstCrossing(t *testing.T) {
	g, err := openGame(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer g.close()
	if err := g.command("new", ""); err != nil {
		t.Fatal(err)
	}
	g.countdown = 0
	y := g.yard
	y.step()
	check := func(cmd string, focus, track int) {
		t.Helper()
		if err := g.command(cmd, ""); err != nil {
			t.Fatal(err)
		}
		if y.Focus != focus || y.Moving[0].Reserved != track || y.Moving[0].Row != 0 {
			t.Fatalf("after %q got switch %d, track %d, row %d", cmd, y.Focus, y.Moving[0].Reserved, y.Moving[0].Row)
		}
	}
	check("right", 2, 8)
	check("up", 0, 8)
	check("down", 2, 8)
	check("right", -1, 12) // last two rows locked at level one
	check("up", 2, 12)
	check("up", 0, 12)
	check("left", 1, 0)
	check("right", -1, 4)
	check("up", 1, 4)
	y.refresh()
	if y.Focus != 1 {
		t.Fatal("manual focus lost on refresh")
	}
	before, _ := json.Marshal(y)
	if err := g.command("menu", ""); err != nil {
		t.Fatal(err)
	}
	if err := g.command("resume", ""); err != nil {
		t.Fatal(err)
	}
	after, _ := json.Marshal(g.yard)
	if !bytes.Equal(before, after) {
		t.Fatal("lost planned route on resume")
	}
	replay := newYard(g.recording.Rules, g.recording.Seed, false)
	replay.step()
	for _, a := range g.recording.Inputs {
		replay.input(a)
	}
	after, _ = json.Marshal(replay)
	if !bytes.Equal(before, after) {
		t.Fatal("replay diverged from manual focus")
	}
}

func TestSequentialNavigation(t *testing.T) {
	y := testYard(t)
	y.step()
	route := slices.Clone(y.Right)
	for _, want := range []int{1, 3, 7} {
		if !y.navigate(1) || y.Focus != want {
			t.Fatal("down", want, y.Focus)
		}
		y.step()
		if y.Focus != want {
			t.Fatal("cursor jumped", y.Focus)
		}
	}
	if y.navigate(1) || y.Focus != 7 || !slices.Equal(route, y.Right) {
		t.Fatal("navigation changed switch settings")
	}
	for y.Moving[0].Row == 0 {
		y.step()
	}
	for _, want := range []int{3, 1} {
		if !y.navigate(-1) || y.Focus != want {
			t.Fatal("up", want, y.Focus)
		}
	}
	if y.navigate(-1) || y.Focus != 1 {
		t.Fatal("moved back past car")
	}
}

func TestSequentialPlanSurvivesCrossings(t *testing.T) {
	y := testYard(t)
	y.step()
	for i, want := range []int{0, 2, 5, 12} {
		if y.Focus != want || !y.input(Action{Switch: want, Sequential: true, Right: i%2 == 0}) {
			t.Fatal(i, want, y.Focus)
		}
	}
	if y.Moving[0].Reserved != 10 || y.Focus != -1 {
		t.Fatal("plan incomplete")
	}
	y.Next = 1000
	for y.Moving[0].Row < 4 {
		y.step()
		if y.Focus != -1 {
			t.Fatal("asked again for answered switch", y.Focus)
		}
	}
	if y.navigate(-1) {
		t.Fatal("navigation after final crossing")
	}
}

func TestSequentialSharedTurnout(t *testing.T) {
	y := testYard(t)
	y.Level = 16
	y.step()
	for y.Tick < 36 {
		y.step()
	}
	if len(y.Moving) != 2 || y.Moving[0].Row != 1 || y.Focus != 1 {
		t.Fatal("expected two cars approaching shared turnout", y.Focus)
	}
	// Set the earlier car left at the shared fork. The following car can
	// select its first branch, but cannot yet throw the shared switch.
	y.input(Action{Switch: 1, Sequential: true})
	if y.Focus != 0 {
		t.Fatal("expected a decision for the new car", y.Focus)
	}
	y.input(Action{Switch: 0, Sequential: true})
	if y.Focus == 1 || y.Moving[1].Planned != 1 {
		t.Fatal("second car took the leading car's switch")
	}
	// The first car reaches its third switch before the second reaches
	// the shared fork, so that earlier decision takes priority.
	if y.Focus != 3 || !y.input(Action{Switch: 3, Sequential: true}) {
		t.Fatal("missing third switch for leading car", y.Focus)
	}
	for y.Moving[0].Row == 1 {
		y.step()
	}
	if !y.Locked[1] || y.Focus == 1 {
		t.Fatal("switch not protected during crossing")
	}
	for y.Locked[1] {
		y.step()
	}
	if y.Focus != 1 {
		t.Fatal("second car did not get the shared switch", y.Focus)
	}
	y.input(Action{Switch: y.Focus, Sequential: true, Right: true})
	if y.Moving[0].Reserved != 0 || y.Moving[1].Reserved != 4 {
		t.Fatal("wrong reservations after split")
	}
}
