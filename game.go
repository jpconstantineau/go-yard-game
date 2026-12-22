package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type Score struct {
	Name                 string
	Score, Level, Sorted int
}
type Recording struct {
	Version         int
	Seed            uint32
	Rules           Rules
	Inputs          []Action
	ExtraTrainsFrom int `json:",omitempty"`
}
type Game struct {
	mu                sync.Mutex
	db                *sql.DB
	rules             Rules
	yard              *Yard
	recording         Recording
	profile, mode     string
	scores            []Score
	best              *Recording
	cursor, countdown int
	saved             bool
	last              time.Time
}
type Frame struct {
	Yard                   *Yard
	Mode, Profile          string
	Scores                 []Score
	Saved, Replay          bool
	ConfirmReplace         bool
	Countdown              int
	NextTrain              int
	LevelSize, StrikeLimit int
	Sounds                 []string
}

var errConfirmReplace = errors.New("confirm replacing the current save")

func openGame(dir string) (*Game, error) {
	rules, err := readRules(filepath.Join(dir, "rules.json"))
	if err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", filepath.Join(dir, "yardmaster.db"))
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	g := &Game{db: db, rules: rules, profile: "Operator"}
	if err = g.init(); err != nil {
		db.Close()
		return nil, err
	}
	return g, nil
}
func (g *Game) init() error {
	var version int
	if err := g.db.QueryRow("PRAGMA user_version").Scan(&version); err != nil {
		return err
	}
	if version > 1 {
		return errors.New("save file needs a newer version of Yardmaster")
	}
	if version == 0 {
		_, err := g.db.Exec(`BEGIN;
 CREATE TABLE saves(name TEXT PRIMARY KEY, state BLOB NOT NULL, recording BLOB NOT NULL);
 CREATE TABLE runs(id INTEGER PRIMARY KEY, name TEXT NOT NULL, score INTEGER NOT NULL, level INTEGER NOT NULL, sorted INTEGER NOT NULL, recording BLOB NOT NULL);
 CREATE INDEX ranking ON runs(score DESC,id);
 CREATE TABLE preferences(key TEXT PRIMARY KEY, value TEXT NOT NULL);
 PRAGMA user_version=1;
 COMMIT;`)
		if err != nil {
			return err
		}
	}
	if err := g.db.QueryRow("SELECT value FROM preferences WHERE key='profile'").Scan(&g.profile); err != nil && err != sql.ErrNoRows {
		return err
	}
	if err := g.ranking(); err != nil {
		return err
	}
	g.attract()
	return g.checkSave()
}
func (g *Game) ranking() error {
	rows, err := g.db.Query("SELECT name,score,level,sorted,recording FROM runs ORDER BY score DESC,id LIMIT 10")
	if err != nil {
		return err
	}
	defer rows.Close()
	g.scores = []Score{}
	g.best = nil
	for rows.Next() {
		var s Score
		var raw []byte
		if err = rows.Scan(&s.Name, &s.Score, &s.Level, &s.Sorted, &raw); err != nil {
			return err
		}
		if len(g.scores) == 0 {
			var rec Recording
			if json.Unmarshal(raw, &rec) == nil && rec.Version == 1 {
				g.best = &rec
			}
		}
		g.scores = append(g.scores, s)
	}
	return rows.Err()
}
func (g *Game) checkSave() error {
	return g.db.QueryRow("SELECT EXISTS(SELECT 1 FROM saves WHERE name=?)", g.profile).Scan(&g.saved)
}

// Settings belong to the operator's installation, independent of the run being replayed.
func (g *Game) Settings() (string, error) {
	var prefs string
	err := g.db.QueryRow("SELECT value FROM preferences WHERE key='settings'").Scan(&prefs)
	if err == sql.ErrNoRows {
		return "{}", nil
	}
	return prefs, err
}

func (g *Game) SetSettings(prefs string) error {
	if len(prefs) > 4096 || !json.Valid([]byte(prefs)) {
		return errors.New("invalid settings")
	}
	_, err := g.db.Exec("INSERT OR REPLACE INTO preferences VALUES('settings',?)", prefs)
	return err
}
func (g *Game) attract() {
	g.mode = "menu"
	g.countdown = 0
	g.cursor = 0
	if g.best != nil {
		g.recording = *g.best
		g.yard = newYard(g.best.Rules, g.best.Seed, false)
	} else {
		g.recording = Recording{}
		g.yard = newYard(g.rules, 3935, true)
		for range 120 {
			g.tickDemo()
		}
		g.yard.Sounds = nil
	}
}
func (g *Game) tickDemo() {
	y := g.yard
	if g.best == nil {
		if y.Over || y.Tick > hz*240 {
			g.attract()
			return
		}
		for _, c := range y.Moving {
			if c.Row < 4 && c.crossing(c.Row)-y.Tick == 13 {
				y.input(Action{Switch: c.Node, Right: c.Dest&(8>>c.Row) != 0})
			}
		}
	} else {
		if y.Over {
			g.attract()
			return
		}
		// Preserve the random sequence of older runs up to the tick when
		// the player resumed with the new traffic rule, if ever.
		from := g.recording.ExtraTrainsFrom
		y.scheduledOnly = from == 0 || y.Tick+1 < from
		for g.cursor < len(g.recording.Inputs) && g.recording.Inputs[g.cursor].Tick == y.Tick {
			y.input(g.recording.Inputs[g.cursor])
			g.cursor++
		}
	}
	y.step()
}
func (g *Game) save() error {
	if g.mode == "menu" || g.mode == "over" {
		return nil
	}
	y := g.yard
	rec, err := json.Marshal(g.recording)
	if err != nil {
		return err
	}
	if !y.Over {
		state, err := json.Marshal(y)
		if err != nil {
			return err
		}
		_, err = g.db.Exec("INSERT OR REPLACE INTO saves VALUES(?,?,?)", g.profile, state, rec)
		if err == nil {
			g.saved = true
			y.Checkpoint = false
		}
		return err
	}
	tx, err := g.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err = tx.Exec("INSERT INTO runs(name,score,level,sorted,recording) VALUES(?,?,?,?,?)", g.profile, y.Score, y.Level, y.Sorted, rec); err != nil {
		return err
	}
	if _, err = tx.Exec("DELETE FROM saves WHERE name=?", g.profile); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	g.saved = false
	g.mode = "over"
	return g.ranking()
}
func (g *Game) close() {
	g.mu.Lock()
	defer g.mu.Unlock()
	if err := g.save(); err != nil {
		log.Println(err)
	}
	g.db.Close()
}
func (g *Game) command(cmd string, value string) error {
	y := g.yard
	switch cmd {
	case "profile":
		name := strings.TrimSpace(value)
		if g.mode != "menu" || name == "" || len([]rune(name)) > 16 {
			return errors.New("enter a player name of up to 16 letters")
		}
		if _, err := g.db.Exec("INSERT OR REPLACE INTO preferences VALUES('profile',?)", name); err != nil {
			return err
		}
		g.profile = name
		return g.checkSave()
	case "new", "replace":
		// A second click can already be queued when the menu disappears.
		// Never restart a running shift or prompt for its replacement.
		if g.mode != "menu" {
			return nil
		}
		if err := g.checkSave(); err != nil {
			return err
		}
		if g.saved && (cmd != "replace" || value != g.profile) {
			return errConfirmReplace
		}
		seed := uint32(time.Now().UnixNano())
		g.yard = newYard(g.rules, seed, false)
		g.recording = Recording{Version: 1, Seed: seed, Rules: g.rules, ExtraTrainsFrom: 1}
		g.mode = "play"
		g.countdown = hz * 3
		return g.save()
	case "resume":
		if g.mode == "menu" && g.saved {
			var state, raw []byte
			if err := g.db.QueryRow("SELECT state,recording FROM saves WHERE name=?", g.profile).Scan(&state, &raw); err != nil {
				return err
			}
			var restore Yard
			var rec Recording
			if json.Unmarshal(state, &restore) != nil || json.Unmarshal(raw, &rec) != nil || rec.Version != 1 {
				return errors.New("incompatible save")
			}
			if rec.ExtraTrainsFrom == 0 {
				rec.ExtraTrainsFrom = restore.Tick + 1
				restore.LastRelease = max(0, restore.Next-restore.interval())
			}
			// Older snapshots selected the nearest deadline across cars.
			// Restore any advance decisions before recomputing the circle.
			for i := range restore.Moving {
				car := &restore.Moving[i]
				for row := range min(car.Planned, len(car.Answered)) {
					car.Answered[row] = true
				}
				car.Planned = 0
			}
			restore.focusNext()
			g.yard = &restore
			g.recording = rec
		} else if g.mode != "pause" {
			return nil
		}
		g.mode = "play"
		g.countdown = hz * 3
	case "pause":
		if g.mode == "play" {
			g.mode = "pause"
			g.countdown = 0
			return g.save()
		}
	case "menu":
		if err := g.save(); err != nil {
			return err
		}
		g.attract()
	default:
		if g.mode != "play" || g.countdown > 0 {
			return nil
		}
		a := Action{Tick: y.Tick, Switch: y.Focus, Sequential: true, Right: cmd == "right"}
		switch cmd {
		case "up":
			a.Move = -1
		case "down":
			a.Move = 1
		case "right", "left":
			a.CarID = y.FocusCar
		default:
			if !strings.HasPrefix(cmd, "switch:") {
				return nil
			}
			a.Switch = strings.Index("5rydfhjzxcvbnm,", strings.TrimPrefix(cmd, "switch:"))
			if a.Switch < 0 {
				return nil
			}
			a.Sequential = false
			a.Right = !y.Right[a.Switch]
		}
		if y.input(a) {
			g.recording.Inputs = append(g.recording.Inputs, a)
		}
	}
	return nil
}

func (g *Game) Frame(cmd, value string) (Frame, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	now := time.Now()
	if g.last.IsZero() || now.Sub(g.last) > time.Second {
		g.last = now
	}
	for now.Sub(g.last) >= time.Second/hz {
		g.last = g.last.Add(time.Second / hz)
		switch g.mode {
		case "menu":
			g.tickDemo()
		case "play":
			if g.countdown > 0 {
				g.countdown--
				continue
			}
			g.yard.step()
			if g.yard.Checkpoint || g.yard.Tick%(hz*15) == 0 {
				if err := g.save(); err != nil {
					return Frame{}, err
				}
			}
		}
	}
	confirm := false
	if cmd != "" {
		if err := g.command(cmd, value); errors.Is(err, errConfirmReplace) {
			confirm = true
		} else if err != nil {
			return Frame{}, err
		}
	}
	sounds := g.yard.Sounds
	g.yard.Sounds = nil
	// Menu help describes a new shift, even while an older run is replaying.
	rules := g.yard.Rules
	if g.mode == "menu" {
		rules = g.rules
	}
	nextTrain, _ := g.yard.nextTrain()
	return Frame{
		Yard: g.yard, Mode: g.mode, Profile: g.profile, Scores: g.scores,
		Saved: g.saved, ConfirmReplace: confirm, Replay: g.best != nil,
		Countdown: (g.countdown + hz - 1) / hz, Sounds: sounds, NextTrain: nextTrain,
		LevelSize: rules.LevelSize, StrikeLimit: rules.StrikeLimit,
	}, nil
}
