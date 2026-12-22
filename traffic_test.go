package main

import "testing"

// Release the last waiting car at the fastest cadence. It is still rolling
// when the queue first becomes empty.
func lastCar(t *testing.T, untilPickup int) *Yard {
	t.Helper()
	y := testYard(t)
	y.Level = 16
	y.Trains = []Train{{Origin: 4, Cars: []Car{y.car(0)}}}
	for i := range y.Tracks {
		y.Tracks[i].Due = 1 + untilPickup + i*hz
		y.Tracks[i].Returns = []Car{y.car(0)}
	}
	y.step()
	if len(y.Trains) != 0 || len(y.Moving) != 1 {
		t.Fatal("expected the last car on the hump")
	}
	return y
}

func TestEmptyQueueWaitsForScheduledTrain(t *testing.T) {
	for _, gap := range []int{8 * hz, 10 * hz, 15 * hz, 20 * hz} {
		y := lastCar(t, gap)
		returning := y.Tracks[0].Returns[0]
		for range gap - 1 {
			y.step()
		}
		if y.Arrivals != 0 || len(y.Trains) != 0 {
			t.Fatal("extra train before scheduled pickup", gap)
		}
		y.step()
		if y.Arrivals != 1 || y.Departures != 1 || len(y.Moving) != 1 || y.Moving[0].ID != returning.ID {
			t.Fatal("scheduled train lost priority", gap)
		}
	}
}

func TestEmptyQueueDispatchesExtraTrain(t *testing.T) {
	y := lastCar(t, 20*hz+1)
	for range 10*hz - 1 {
		y.step()
	}
	if y.Arrivals != 0 || len(y.Trains) != 0 {
		t.Fatal("extra train arrived early")
	}
	score, serial := y.Score, y.Serial
	y.Checkpoint = false
	y.step()
	if y.Arrivals != 1 || y.Departures != 0 || len(y.Trains) != 1 || !y.Checkpoint {
		t.Fatal("expected one inbound train and a checkpoint after ten seconds")
	}
	if len(y.Moving) != 1 || y.Moving[0].Start != y.Tick || y.Moving[0].ID <= serial {
		t.Fatal("the first fresh car should launch immediately")
	}
	if y.Score != score || !y.Tracks[y.Trains[0].Origin].Active {
		t.Fatal("extra train changed score or came from a closed route")
	}
	for i, tr := range y.Tracks {
		if tr.Due != 2+20*hz+i*hz || len(tr.Returns) != 1 || tr.LastVisit != -1000 {
			t.Fatal("extra train changed a pickup or brought a return back early", i)
		}
	}
}

func TestWaitingCarsPreventExtraTrain(t *testing.T) {
	y := lastCar(t, 60*hz)
	for range 8 * hz {
		y.step()
	}
	for i := range y.Tracks {
		y.Tracks[i].Used = y.Rules.Capacity
	}
	for range 30 * hz {
		y.step()
	}
	if y.Arrivals != 1 || len(y.Trains) != 1 || len(y.Moving) != 0 {
		t.Fatal("expected one waiting train while the tracks are full")
	}
	first := y.Trains[0].Cars[0]
	y.Tracks[0].Used = 0
	y.step()
	if len(y.Moving) != 1 || y.Moving[0].ID != first.ID {
		t.Fatal("lost the first waiting car")
	}
}

func TestEmptyQueueResumeAndReplay(t *testing.T) {
	g, err := openGame(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer g.close()
	if err := g.command("new", ""); err != nil {
		t.Fatal(err)
	}
	g.yard = lastCar(t, 40*hz)
	for range 7 * hz {
		g.yard.step()
	}
	if err := g.command("menu", ""); err != nil {
		t.Fatal(err)
	}
	f, err := g.Frame("resume", "")
	if err != nil || f.NextTrain-f.Yard.Tick != 3*hz {
		t.Fatal("expected three seconds left after resume", err)
	}
	rec := g.recording
	replay := &Game{yard: lastCar(t, 40*hz), best: &rec, recording: rec}
	for range 3 * hz {
		g.yard.step()
	}
	for range 10 * hz {
		replay.tickDemo()
	}
	if g.yard.Arrivals != 1 || replay.yard.Arrivals != 1 || replay.yard.Seed != g.yard.Seed {
		t.Fatal("replay did not regenerate the extra train")
	}
}

func TestOlderRecordingKeepsItsTrafficUntilResume(t *testing.T) {
	rec := Recording{Version: 1}
	g := &Game{yard: lastCar(t, 40*hz), best: &rec, recording: rec}
	for range 12 * hz {
		g.tickDemo()
	}
	if g.yard.Arrivals != 0 {
		t.Fatal("changed a completed recording's traffic")
	}
	g.recording.ExtraTrainsFrom = g.yard.Tick + 2
	g.tickDemo()
	if g.yard.Arrivals != 0 {
		t.Fatal("dispatched before the recorded resume")
	}
	g.tickDemo()
	if g.yard.Arrivals != 1 {
		t.Fatal("did not dispatch after an overdue resume")
	}
}
