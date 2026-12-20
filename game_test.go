package main

import "testing"

func TestSwitchModeSurvivesRestartAndResume(t *testing.T) {
	dir := t.TempDir()
	open := func() *Game {
		t.Helper()
		g, err := openGame(dir)
		if err != nil {
			t.Fatal(err)
		}
		return g
	}
	g := open()
	if err := g.command("new", ""); err != nil {
		g.close()
		t.Fatal(err)
	}
	seed := g.yard.Seed
	for _, prefs := range []string{`{"seq":false}`, `{"seq":true}`} {
		err := g.SetSettings(prefs)
		g.close()
		if err != nil {
			t.Fatal(err)
		}
		g = open()
		if err := g.command("resume", ""); err != nil || g.yard.Seed != seed {
			g.close()
			t.Fatalf("could not resume original shift: %v", err)
		}
		got, err := g.Settings()
		if err != nil || got != prefs {
			g.close()
			t.Fatalf("restored settings %q, want %q: %v", got, prefs, err)
		}
	}
	g.close()
}

// A double click can enqueue two actions before the first Frame reaches React.
func TestDuplicateStart(t *testing.T) {
	g, err := openGame(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer g.close()
	first, err := g.Frame("new", "")
	if err != nil {
		t.Fatal(err)
	}
	for _, cmd := range []string{"new", "replace", "switch:5"} {
		t.Run(cmd, func(t *testing.T) {
			second, err := g.Frame(cmd, "")
			if err != nil {
				t.Fatal(err)
			}
			if second.Mode != "play" || second.Yard != first.Yard || second.ConfirmReplace {
				t.Fatal("duplicate start replaced the running shift")
			}
		})
	}
}

func TestSavedShiftRequiresConfirmation(t *testing.T) {
	g, err := openGame(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer g.close()
	frame := func(cmd, value string) Frame {
		t.Helper()
		f, err := g.Frame(cmd, value)
		if err != nil {
			t.Fatal(err)
		}
		return f
	}
	first := frame("new", "")
	frame("menu", "")
	for _, cmd := range []string{"new", "replace"} {
		f := frame(cmd, "Different operator")
		if !f.ConfirmReplace || f.Mode != "menu" || !f.Saved {
			t.Fatal("missing confirmation for", cmd)
		}
	}
	if frame("", "").ConfirmReplace {
		t.Fatal("prompt repeated after cancel")
	}
	if f := frame("resume", ""); f.Mode != "play" || f.Yard.Seed != first.Yard.Seed {
		t.Fatal("lost original save")
	}
	frame("menu", "")
	prompt := frame("new", "")
	if f := frame("replace", prompt.Profile); f.Mode != "play" || f.ConfirmReplace || !f.Saved {
		t.Fatal("confirmed replacement failed")
	}
}
