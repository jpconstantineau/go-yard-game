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

func TestSequentialResumeEarlierSave(t *testing.T) {
	g, err := openGame(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer g.close()
	if err := g.command("new", ""); err != nil {
		t.Fatal(err)
	}
	g.yard.step()
	g.yard.Moving[0].Planned = 1
	g.yard.FocusCar = 0
	g.yard.Rules.LevelSize, g.yard.Rules.StrikeLimit = 25, 5
	if err := g.command("menu", ""); err != nil {
		t.Fatal(err)
	}
	f, err := g.Frame("resume", "")
	if err != nil {
		t.Fatal(err)
	}
	if f.Yard.Focus != 1 || f.Yard.FocusCar != f.Yard.Moving[0].ID || f.LevelSize != 25 || f.StrikeLimit != 5 {
		t.Fatal("old save lost planned branch or original rules")
	}
}

func TestSequentialDepartureDoesNotReopenLeadRoute(t *testing.T) {
	y := testYard(t)
	y.Level = 16
	y.Tracks[1].Used = y.Rules.Capacity
	y.Trains[0].Cars[0].Dest = 1
	for y.Tick < 36 {
		y.step()
	}
	for _, node := range []int{1, 3} {
		if !y.input(Action{Switch: node, Sequential: true, CarID: y.FocusCar}) {
			t.Fatal("could not set switch", node)
		}
	}
	if y.Focus != 0 || y.FocusCar != y.Moving[1].ID {
		t.Fatal("full track should leave no more choices for the lead car")
	}
	y.visit(1)
	y.refresh()
	if y.Focus != 0 || y.FocusCar != y.Moving[1].ID {
		t.Fatal("departure stole focus")
	}
	for y.Moving[0].Row < 4 {
		y.step()
	}
	if !y.Moving[0].Forced {
		t.Fatal("departure turned a forced diversion into an avoidable miss")
	}
}

func TestSequentialPlanSurvivesCrossings(t *testing.T) {
	y := testYard(t)
	y.step()
	for i, want := range []int{0, 2, 5, 12} {
		if y.Focus != want || !y.input(Action{Switch: want, Sequential: true, CarID: y.FocusCar, Right: i%2 == 0}) {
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

func TestSequentialLeadCar(t *testing.T) {
	y := testYard(t)
	y.Level = 16
	y.step()
	for _, node := range []int{0, 1} {
		if !y.input(Action{Switch: node, Sequential: true, CarID: y.FocusCar}) {
			t.Fatal("could not plan first two switches")
		}
	}
	for y.Tick < 36 {
		y.step()
	}
	if len(y.Moving) != 2 || y.Focus != 3 {
		t.Fatalf("second launch at tick %d stole focus: got %d, want lead switch 3", y.Tick, y.Focus)
	}
	for _, node := range []int{3, 7} {
		if y.Focus != node || !y.input(Action{Switch: node, Sequential: true, CarID: y.FocusCar}) {
			t.Fatalf("expected lead switch %d, got %d", node, y.Focus)
		}
	}
	if y.Focus != 0 || y.Moving[0].Row != 1 {
		t.Fatal("did not immediately hand off to the second car", y.Focus)
	}
}

func TestSequentialLeadCarWithoutInput(t *testing.T) {
	y := testYard(t)
	y.Level = 16
	y.step()
	for y.Moving[0].Row < 4 {
		lead := y.Moving[0]
		if y.Focus != lead.Node {
			t.Fatalf("tick %d: got switch %d, lead car approaching %d", y.Tick, y.Focus, lead.Node)
		}
		y.step()
	}
	if y.Focus != y.Moving[1].Node {
		t.Fatal("did not follow second car after final crossing")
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
	// Plan all of the lead car's route before handing over the circle.
	for _, node := range []int{1, 3, 7} {
		if y.Focus != node || !y.input(Action{Switch: node, Sequential: true, CarID: y.FocusCar}) {
			t.Fatalf("expected lead switch %d, got %d", node, y.Focus)
		}
	}
	if y.Focus != 0 || !y.input(Action{Switch: 0, Sequential: true, CarID: y.FocusCar}) {
		t.Fatal("expected a decision for the new car", y.Focus)
	}
	if y.Focus != 1 || y.FocusCar != y.Moving[1].ID || !y.input(Action{Switch: 1, Sequential: true, CarID: y.FocusCar, Right: true}) {
		t.Fatal("second car could not queue its turn")
	}
	if y.Right[1] || y.Moving[0].Reserved != 0 || y.Moving[1].Reserved != 4 {
		t.Fatal("queued choice disturbed the lead car")
	}
	for y.Moving[0].Row == 1 {
		y.step()
	}
	if !y.Locked[1] || y.Right[1] {
		t.Fatal("switch not protected during crossing")
	}
	for y.Locked[1] {
		y.step()
	}
	if !y.Right[1] || y.Focus != 4 {
		t.Fatal("queued turn did not take effect on clearance", y.Focus)
	}
}

func TestSequentialReplayQueuedTurn(t *testing.T) {
	g, err := openGame(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer g.close()
	// Start a reproducible shift at the fastest cadence with all tracks open.
	g.rules.Active = []int{16}
	g.rules.Intervals = []float64{1.75}
	g.rules.FirstSwitchSeconds = 0
	if err := g.command("new", ""); err != nil {
		t.Fatal(err)
	}
	g.countdown = 0
	for range 36 {
		g.yard.step()
	}
	for _, cmd := range []string{"left", "left", "left", "left", "right"} {
		if err := g.command(cmd, ""); err != nil {
			t.Fatal(err)
		}
	}
	if len(g.recording.Inputs) != 5 || g.yard.Moving[0].Reserved != 0 || g.yard.Moving[1].Reserved != 4 {
		t.Fatal("failed to record two different routes at the shared switch")
	}
	if err := g.command("menu", ""); err != nil {
		t.Fatal(err)
	}
	if err := g.command("resume", ""); err != nil {
		t.Fatal(err)
	}
	rec := g.recording
	replay := &Game{best: &rec}
	replay.attract()
	for g.yard.Tick < 200 {
		g.yard.step()
	}
	for replay.yard.Tick < 200 {
		replay.tickDemo()
	}
	live, _ := json.Marshal(g.yard)
	played, _ := json.Marshal(replay.yard)
	if !bytes.Equal(live, played) {
		t.Fatal("resumed shift and replay diverged after a queued turn")
	}
}

func TestSequentialSkippedDecision(t *testing.T) {
	y := testYard(t)
	y.Level = 16
	for y.Tick < 36 {
		y.step()
	}
	if !y.navigate(1) || !y.navigate(1) || y.Focus != 7 {
		t.Fatal("could not browse ahead to the last switch")
	}
	if !y.input(Action{Switch: 7, Sequential: true, CarID: y.FocusCar}) || y.Focus != 1 {
		t.Fatal("browsing skipped an unanswered switch", y.Focus)
	}
	for _, node := range []int{1, 3} {
		if y.Focus != node || !y.input(Action{Switch: node, Sequential: true, CarID: y.FocusCar}) {
			t.Fatal("lost outstanding decision", node, y.Focus)
		}
	}
	if y.Focus != 0 || y.FocusCar != y.Moving[1].ID {
		t.Fatal("did not remember the last answer")
	}
}

func TestSequentialThreeCarsShareSwitches(t *testing.T) {
	y := testYard(t)
	y.Level = 16
	y.step()
	for _, node := range []int{0, 1, 3, 7} {
		y.input(Action{Switch: node, Sequential: true, CarID: y.FocusCar})
	}
	for y.Tick < 36 {
		y.step()
	}
	y.input(Action{Switch: 0, Sequential: true, CarID: y.FocusCar})
	if y.Focus != 1 || !y.input(Action{Switch: 1, Sequential: true, CarID: y.FocusCar}) {
		t.Fatal("expected second car at shared fork")
	}
	for y.Tick < 71 {
		y.step()
	}
	if len(y.Moving) != 3 || y.Focus != 3 || y.FocusCar != y.Moving[1].ID {
		t.Fatal("third launch interrupted second car", y.Focus)
	}
	for _, node := range []int{3, 7, 0} {
		if y.Focus != node || !y.input(Action{Switch: node, Sequential: true, CarID: y.FocusCar, Right: node != 3}) {
			t.Fatal("could not queue switch", node, y.Focus)
		}
	}
	if y.Right[7] || y.Moving[0].Reserved != 0 || y.Moving[1].Reserved != 1 || y.Moving[2].Reserved != 8 {
		t.Fatal("shared decisions were not independent")
	}
}
