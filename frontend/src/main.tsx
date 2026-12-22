import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Application } from "@wailsio/runtime";
import {
  Frame as request,
  Settings,
  SetSettings,
} from "../bindings/yardmaster/game";
import type { Frame } from "../bindings/yardmaster/models";
import { Scene, weather, inspectionViews } from "./yard";
import { crossingTime } from "./render/alignment";
import { Sound, audioSettings, Mix } from "./audio";
import {
  afterPaint,
  finishLoading,
  isLoading,
  showLoading,
  startupFailed,
} from "./loading";
import switchMark from "./mark.svg";

const keys = "5rydfhjzxcvbnm,";
const colors = [
  "#ffb136",
  "#ef9d95",
  "#e99de8",
  "#c4b4ff",
  "#78cdf4",
  "#92efcd",
  "#c2d974",
  "#ffaa82",
  "#ef9170",
  "#dd9db2",
  "#a5b8ff",
  "#e6dc79",
  "#91e0bd",
  "#eaba93",
  "#a8c4da",
  "#ffddd4",
];
const clock = (ticks: number) => {
  const s = Math.max(0, Math.ceil(ticks / 20));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
};
const queue: [string, string, boolean?][] = [];
function send(cmd: string, value = "") {
  queue.push([cmd, value]);
}
function transition(message: string, cmd: string, value = "") {
  if (isLoading()) return;
  showLoading(message);
  // Only the frame for this command can clear its loading indicator.
  queue.push([cmd, value, true]);
}
function Icon({ id }: { id: string }) {
  const paths: Record<string, string> = {
    play: "M6 4 L19 12 6 20Z",
    back: "M4 11a8 8 0 1 1 2 7M4 4v7h7M12 8v5l3 2",
    exit: "M10 4H4v16h6M9 12h12m-5-5 5 5-5 5",
    pause: "M8 5v14m8-14v14",
    sound: "M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8m3-11q7 7 0 14",
    mute: "M3 9h4l5-5v16l-5-5H3ZM16 9l6 6m0-6-6 6",
    options:
      "M3 6h6m4 0h8M3 12h10m4 0h4M3 18h3m4 0h11 M9 4v4h4V4ZM13 10v4h4v-4ZM6 16v4h4v-4Z",
    user: "M8 8a4 4 0 1 1 8 0 4 4 0 1 1-8 0M4 21v-2q0-5 8-5t8 5v2Z",
    help: "M12 21a9 9 0 1 0 0-18 9 9 0 1 0 0 18M9 9a3 3 0 1 1 5 2l-2 2v1m0 2v1",
  };
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      fill={id === "play" ? "currentColor" : "none"}
    >
      <path d={paths[id]} />
    </svg>
  );
}
function Mark() {
  return <img src={switchMark} width="45" height="37" alt="" />;
}
showLoading("Loading settings…");
const prefs = JSON.parse(await Settings());
const sound = new Sound();
function App() {
  const host = useRef<HTMLDivElement>(null),
    scene = useRef<Scene | null>(null);
  const [data, set] = useState<Frame>(),
    [spots, place] = useState<ReturnType<Scene["draw"]>>();
  const [panel, open] = useState(""),
    [error, warn] = useState(""),
    [name, rename] = useState("");
  const [lesson, teach] = useState(-1);
  const [inspection, setInspection] = useState(-1);
  function inspect(index: number) {
    if (play) send("pause");
    if (index === -1) scene.current?.reset();
    else scene.current?.inspect(index);
    setInspection(index);
  }
  const [seq, sequential] = useState<boolean>(prefs.seq ?? true),
    [trace, setTrace] = useState<boolean>(prefs.trace ?? true),
    [bindings, rebind] = useState<string>(prefs.keys ?? keys),
    [editing, edit] = useState(-1);
  const [mix, setMix] = useState<Mix>(prefs.mix ?? audioSettings),
    [muted, mute] = useState<boolean>(prefs.muted ?? false);
  const mode = data?.Mode,
    y = data?.Yard,
    menu = mode === "menu",
    play = mode === "play";
  const previousSeq = useRef(seq);
  useEffect(() => {
    sound.set(mix, muted);
    const save = () => {
      void SetSettings(
        JSON.stringify({ keys: bindings, seq, mix, muted, trace }),
      ).catch((e) => warn(String(e)));
    };
    // Save a mode change immediately, even if the player closes Settings
    // and quits. Keep slider changes debounced.
    if (previousSeq.current !== seq) {
      previousSeq.current = seq;
      save();
      return;
    }
    const id = setTimeout(save, 100);
    return () => clearTimeout(id);
  }, [bindings, seq, mix, muted, trace]);
  useEffect(() => {
    let world: Scene;
    try {
      showLoading("Preparing the yard…");
      world = new Scene(host.current!);
      scene.current = world;
    } catch (e) {
      startupFailed("3D rendering unavailable. " + String(e));
      return;
    }
    let last = -1,
      oldMode = "",
      lastRain = 0,
      tickStart = 0;
    async function loop() {
      const [cmd, value, loading] = queue.shift() ?? ["", ""];
      const first = last === -1;
      try {
        if (loading) await afterPaint();
        const f = await request(cmd, value),
          game = f.Yard!;
        {
          const now = performance.now();
          if (last !== game.Tick || oldMode !== f.Mode) tickStart = now;
          const fraction =
            f.Mode === "play" || f.Mode === "menu"
              ? Math.min(0.999, (now - tickStart) / 50)
              : 0;
          place(world.draw(game, f.Mode === "menu", game.Tick + fraction));
          last = game.Tick;
          oldMode = f.Mode;
        }
        const pan = ((game.Moving?.[0]?.Reserved ?? 7.5) - 7.5) / 10;
        for (const s of f.Sounds ?? []) sound.play(s, pan);
        if (weather(game) === "Rain" && performance.now() - lastRain > 380) {
          sound.hiss(2300, 1.3, 0.23, 1);
          lastRain = performance.now();
        }
        if (f.ConfirmReplace) open("replace");
        set(f);
        if (first || loading) {
          await afterPaint();
          finishLoading();
          if (first && f.Mode === "menu") world.prepareGameplay();
        }
      } catch (e) {
        if (first) {
          startupFailed(e);
          return;
        }
        if (loading) finishLoading();
        warn(String(e));
        await new Promise((r) => setTimeout(r, 800));
      }
      requestAnimationFrame(loop);
    }
    showLoading("Loading locomotives and freight cars…");
    void world.fleet.ready
      .then(async () => {
        showLoading("Rendering the yard…");
        await afterPaint();
        await loop();
      })
      .catch(startupFailed);
  }, []);
  useEffect(() => {
    if (scene.current) scene.current.showTrace = trace;
  }, [trace]);
  function start() {
    scene.current?.reset();
    transition(
      data?.Saved ? "Checking saved game…" : "Starting new game…",
      "new",
    );
  }
  async function quit() {
    if (isLoading()) return;
    showLoading("Closing Yardmaster…");
    await afterPaint();
    try {
      await Application.Quit();
    } catch (e) {
      finishLoading();
      warn(String(e));
    }
  }
  function close() {
    open("");
    edit(-1);
    teach(-1);
  }
  function show(which: string) {
    if (play) send("pause");
    open(which);
  }
  useEffect(() => {
    function press(e: KeyboardEvent) {
      if (
        isLoading() ||
        e.target instanceof HTMLInputElement ||
        e.repeat ||
        e.ctrlKey ||
        e.altKey
      )
        return;
      const k = e.key.toLowerCase();
      if (inspection >= 0) {
        if (k === "escape" || k === "f2") inspect(-1);
        if (k === "arrowright")
          inspect((inspection + 1) % inspectionViews.length);
        if (k === "arrowleft")
          inspect(
            (inspection + inspectionViews.length - 1) % inspectionViews.length,
          );
        return;
      }
      if (k === "f2" && !panel) {
        e.preventDefault();
        inspect(0);
        return;
      }
      if (k === "escape") {
        if (panel) close();
        else if (play) send("pause");
        else if (mode === "pause") send("resume");
        else if (mode === "over") send("menu");
        return;
      }
      if (lesson >= 0 && k !== "enter" && k !== " ") {
        const wanted = seq
          ? ["arrowleft", "arrowright"]
          : [bindings[0], bindings[1]];
        if (k === wanted[lesson]) teach(lesson + 1);
        return;
      }
      if (editing >= 0) {
        if (/^[a-z0-9,./;=\-]$/.test(k)) {
          const next = bindings.split(""),
            other = bindings.indexOf(k);
          if (other >= 0) next[other] = bindings[editing];
          next[editing] = k;
          rebind(next.join(""));
          edit(-1);
        }
        return;
      }
      if (panel) return;
      if (menu && k === "enter") {
        e.preventDefault();
        start();
        return;
      }
      if (!play) return;
      if (k === "f3") {
        e.preventDefault();
        setTrace((on) => !on);
        return;
      }
      if (k === " ") {
        e.preventDefault();
        send("pause");
        return;
      }
      if (k === "home") {
        scene.current?.reset();
        return;
      }
      if (
        seq &&
        ["arrowleft", "arrowright", "arrowup", "arrowdown"].includes(k)
      ) {
        e.preventDefault();
        send(k.slice(5));
      }
      if (!seq && bindings.includes(k))
        send("switch:" + keys[bindings.indexOf(k)]);
    }
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [mode, panel, seq, bindings, editing, lesson, inspection]);
  const tr = y?.Tracks ?? [],
    rules = y?.Rules,
    codes = rules?.Codes ?? [],
    names = rules?.Names ?? [];
  const next = (y?.Trains ?? []).flatMap((i) => i.Cars ?? []).slice(0, 3);
  const current =
    (seq ? y?.Moving?.find((car) => car.ID === y.FocusCar) : undefined) ??
    y?.Moving?.at(-1);
  const number = (i: number) => String(i + 1).padStart(2, "0");
  const target = current?.Dest ?? next[0]?.Dest;
  const aligned = current?.Reserved === current?.Dest;
  const guideButton = (
    <button
      className="guide-toggle"
      aria-pressed={trace}
      onClick={() => setTrace((on) => !on)}
    >
      Route trace {trace ? "on" : "off"} <kbd>F3</kbd>
    </button>
  );
  const common = (
    <div className="tools">
      <button
        title="Inspect the fleet (F2)"
        onClick={() => inspect(0)}
        aria-label="Inspect the fleet"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M2 7h5l2-3h6l2 3h5v13H2Z" />
          <circle cx="12" cy="13" r="4" />
        </svg>
      </button>
      <button title="How to play" onClick={() => show("help")}>
        <Icon id="help" />
      </button>
      <button
        title={muted ? "Enable audio" : "Mute audio"}
        onClick={() => mute(!muted)}
      >
        <Icon id={muted ? "mute" : "sound"} />
      </button>
      <button title="Settings" onClick={() => show("settings")}>
        <Icon id="options" />
      </button>
      {!menu && (
        <button title="Pause" onClick={() => send("pause")}>
          <Icon id="pause" />
        </button>
      )}
    </div>
  );
  return (
    <>
      <div className="scene" ref={host} />
      {error && (
        <button className="error" onClick={() => warn("")}>
          {error}
        </button>
      )}
      {inspection >= 0 && (
        <div className="inspection">
          <button
            onClick={() =>
              inspect(
                (inspection + inspectionViews.length - 1) %
                  inspectionViews.length,
              )
            }
          >
            ←
          </button>
          <div>
            <strong>{inspectionViews[inspection]}</strong>
            <small>DRAG TO ORBIT · SCROLL TO ZOOM</small>
          </div>
          <button
            onClick={() => inspect((inspection + 1) % inspectionViews.length)}
          >
            →
          </button>
          <button onClick={() => inspect(-1)}>
            Close <kbd>ESC</kbd>
          </button>
        </div>
      )}
      {data && y && menu && inspection < 0 && (
        <main>
          <div className="menutop">
            <div className="brand">
              <Mark /> PRAIRIE DIVISION
            </div>
            {common}
          </div>
          <div className="home">
            <section>
              <div className="eyebrow">
                <i /> CLASSIFICATION YARD &nbsp; / &nbsp; SK
              </div>
              <h1>
                YARD<span>MASTER</span>
              </h1>
              <div className="profile">
                <button
                  onClick={() => {
                    rename(data.Profile);
                    open("name");
                  }}
                >
                  <Icon id="user" />
                  {data.Profile}
                  <small>CHANGE</small>
                </button>
              </div>
              <div className="actions">
                <button className="primary" onClick={start}>
                  <Icon id="play" />
                  New game <kbd>ENTER</kbd>
                </button>
                <button
                  disabled={!data.Saved}
                  onClick={() => {
                    scene.current?.reset();
                    transition("Resuming saved game…", "resume");
                  }}
                >
                  <Icon id="back" />
                  Resume game
                </button>
                <button onClick={quit}>
                  <Icon id="exit" />
                  Exit
                </button>
              </div>
            </section>
            <aside className="board">
              <div className="boardTitle">
                HIGH SCORES <small>TOP 10</small>
              </div>
              <div className="scoreRow header">
                <span>#</span>
                <span>OPERATOR</span>
                <span>LV</span>
                <span>POINTS</span>
              </div>
              {Array.from({ length: 10 }, (_, i) => {
                const s = data.Scores?.[i];
                return (
                  <div key={i} className={"scoreRow " + (s ? "" : "empty")}>
                    <span>{("0" + (i + 1)).slice(-2)}</span>
                    <span>{s?.Name ?? "—"}</span>
                    <span>{s?.Level ?? "·"}</span>
                    <span>{s?.Score.toLocaleString() ?? "—"}</span>
                  </div>
                );
              })}
            </aside>
          </div>
          <footer>
            <div>
              <b className="live" />{" "}
              {data.Replay ? "BEST RUN REPLAY" : "YARD DEMONSTRATION"}
            </div>
            <div>
              {weather(y).toUpperCase()} &nbsp; / &nbsp;{" "}
              {y.Tracks!.filter((t) => t.Active).length} TRACKS IN SERVICE
            </div>
          </footer>
        </main>
      )}
      {y && data && !menu && inspection < 0 && (
        <>
          <header>
            <div className="brand">
              <Mark />
              YARDMASTER
            </div>
            <div>
              LEVEL <strong>{y.Level}</strong>{" "}
              <span>
                {y.Progress}/{rules?.LevelSize}
              </span>
            </div>
            <div>
              SCORE <strong>{y.Score.toLocaleString()}</strong>
            </div>
            <div className="errors">
              MISROUTES{" "}
              {Array.from({ length: rules!.StrikeLimit }, (_, i) => (
                <i key={i} className={i < y.Streak ? "strike" : ""} />
              ))}
            </div>
            {common}
          </header>
          <div className="badges">
            {trace && (
              <svg
                width="100%"
                height="100%"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {spots?.traces.map(({ id, green, red }) => (
                  <g key={id}>
                    <path d={green + red} stroke="#091514cc" strokeWidth={7} />
                    {green && (
                      <path d={green} stroke="#4dff9a" strokeWidth={4} />
                    )}
                    {red && (
                      <path
                        d={red}
                        stroke="#ff574f"
                        strokeWidth={4}
                        strokeDasharray="10 6"
                      />
                    )}
                  </g>
                ))}
              </svg>
            )}
            {spots?.switches.map((pos, i) => {
              const direction = y.Right![i] ? "↘" : "↙";
              const state =
                (seq ? y.Focus : y.IndividualFocus) === i
                  ? "focus"
                  : y.Locked![i]
                    ? "locked"
                    : "";
              if (seq)
                return (
                  <span key={i} style={pos} className={"turnout " + state}>
                    {direction}
                  </span>
                );
              return (
                <button
                  key={i}
                  style={pos}
                  className={"key " + state}
                  disabled={y.Locked![i]}
                  onClick={() => send("switch:" + keys[i])}
                >
                  <b>{bindings[i].toUpperCase()}</b>
                  <span>{direction}</span>
                </button>
              );
            })}
            {spots?.cars.map((pos, i) => {
              const c = y.Moving?.[i];
              if (!c) return null;
              return (
                <div
                  className="flag"
                  key={c.ID}
                  style={{
                    ...pos,
                    top:
                      c.Row === 0
                        ? `max(${pos.top}, calc(max(48px, 8vh) + 2.9rem))`
                        : pos.top,
                    background: colors[c.Dest],
                  }}
                >
                  {codes[c.Dest]}
                </div>
              );
            })}
          </div>
          {target !== undefined && (
            <div className="launch">
              <div>
                <strong style={{ color: colors[target] }}>
                  {codes[target]} · {number(target)}
                </strong>{" "}
                {rules?.Cities?.[target]}
              </div>
              {trace && current ? (
                <>
                  <div className={aligned ? "on-route" : "off-route"}>
                    {aligned
                      ? "✓ On course"
                      : "✕ Heading to " +
                        codes[current.Reserved] +
                        " · " +
                        number(current.Reserved)}
                  </div>
                  {current.Row === 0 && (
                    <div className="deadline">
                      First {target < 8 ? "↙ LEFT" : "↘ RIGHT"} ·{" "}
                      {(
                        (current.Start +
                          crossingTime(
                            current.Duration,
                            current.ExtraApproach,
                            0,
                          ) -
                          y.Tick) /
                        20
                      ).toFixed(1)}
                      s
                    </div>
                  )}
                </>
              ) : (
                <small>
                  {current ? "CAR #" + current.ID : "READY TO LAUNCH"}
                </small>
              )}
            </div>
          )}
          <div className="preview">
            <small>
              {y.Trains?.length
                ? "NEXT · FROM " + codes[y.Trains[0].Origin]
                : "NEXT TRAIN IN " + clock(data!.NextTrain - y.Tick)}
            </small>
            <div className="manifest">
              {next.map((c) => (
                <div key={c.ID} title={rules?.Cities?.[c.Dest]}>
                  <strong style={{ color: colors[c.Dest] }}>
                    {codes[c.Dest]} · {number(c.Dest)}
                  </strong>
                  {names[c.Kind]}
                </div>
              ))}
            </div>
          </div>
          <div className="status">
            <div className="control-mode">
              {seq ? "SEQUENTIAL" : "INDIVIDUAL SWITCHES"}
            </div>
            {seq && (
              <div className="arrow-guide">
                <kbd>←</kbd>
                <kbd>→</kbd> Set &amp; advance
                <kbd>↑</kbd>
                <kbd>↓</kbd> Move circle
              </div>
            )}
            <div>
              {weather(y)} &nbsp;·&nbsp; {y.Trains?.length ?? 0}{" "}
              {y.Trains?.length === 1 ? "train" : "trains"} queued
            </div>
            {guideButton}
            {y.Tick - y.LastAt < 55 && <b>{y.Last}</b>}
          </div>
          <div className="tracks">
            {tr.map((t, i) => (
              <div
                className={
                  !t.Active ? "offline" : trace && i === target ? "target" : ""
                }
                key={i}
                title={
                  rules!.Cities![i] + " · " + (t.Cars?.length ?? 0) + " cars"
                }
              >
                <small>{number(i)}</small>
                <b style={{ color: t.Active ? colors[i] : "" }}>{codes[i]}</b>
                <div className="gauge">
                  <i
                    style={{
                      width:
                        ((t.Used + t.Reserved) / rules!.Capacity) * 100 + "%",
                      background: colors[i],
                    }}
                  />
                </div>
                {t.Active ? clock(t.Due - y.Tick) : "—"}
              </div>
            ))}
          </div>
          {data.Countdown > 0 && <div className="count">{data.Countdown}</div>}
        </>
      )}
      {inspection < 0 && (panel || mode === "pause" || mode === "over") && (
        <div className="shade">
          <section className="panel">
            {panel && (
              <button className="x" onClick={close}>
                ×
              </button>
            )}
            {panel === "settings" ? (
              <>
                <h2>Settings</h2>
                <div className="pair">
                  <button
                    className={!seq ? "primary" : ""}
                    onClick={() => sequential(false)}
                  >
                    Individual
                  </button>
                  <button
                    className={seq ? "primary" : ""}
                    onClick={() => {
                      edit(-1);
                      sequential(true);
                    }}
                  >
                    Sequential
                  </button>
                </div>
                <p>
                  {seq
                    ? "← and → set the switch and advance immediately. ↑ and ↓ move the gold circle without changing the route."
                    : "Select a switch key to reassign it."}
                </p>
                {!seq && (
                  <div className="bindings">
                    {bindings.split("").map((k, i) => (
                      <button
                        key={i}
                        className={editing === i ? "primary" : ""}
                        onClick={() => edit(i)}
                      >
                        {editing === i ? "?" : k.toUpperCase()}
                      </button>
                    ))}
                  </div>
                )}
                {guideButton}
                {(Object.keys(mix) as (keyof Mix)[]).map((k) => (
                  <label key={k}>
                    {k}
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={mix[k]}
                      onChange={(e) => setMix({ ...mix, [k]: +e.target.value })}
                    />
                  </label>
                ))}
                <button className="primary" onClick={close}>
                  Done
                </button>
              </>
            ) : panel === "name" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  transition("Loading operator…", "profile", name);
                  close();
                }}
              >
                <h2>Operator</h2>
                <p>
                  Enter an existing name to return to that operator’s saved
                  shift, or choose a new one.
                </p>
                <input
                  autoFocus
                  maxLength={16}
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                />
                <button className="primary" disabled={!name.trim()}>
                  Select operator
                </button>
              </form>
            ) : panel === "replace" ? (
              <>
                <h2>Replace saved game?</h2>
                <p>
                  {data?.Profile} already has an unfinished shift. Starting over
                  replaces it permanently.
                </p>
                <button
                  className="primary"
                  onClick={() => {
                    close();
                    transition("Starting new game…", "replace", data!.Profile);
                  }}
                >
                  Replace and start
                </button>
                <button onClick={close}>Cancel</button>
              </>
            ) : panel === "help" && lesson >= 0 ? (
              <>
                <h2>Route to Brandon</h2>
                <p>
                  Practice on the starting layout. The car marked BRN needs
                  track 5.
                </p>
                <div className="lesson">
                  <b>BRN</b>
                  <br />
                  {seq ? (
                    <>
                      <span
                        className={lesson === 0 ? "turnout focus" : "turnout"}
                      >
                        {lesson > 0 ? "↙" : "↘"}
                      </span>
                      <br />
                      <span
                        className={lesson === 1 ? "turnout focus" : "turnout"}
                      >
                        {lesson > 1 ? "↘" : "↙"}
                      </span>
                      &nbsp; &nbsp; &nbsp; <span className="turnout">↙</span>
                    </>
                  ) : (
                    <>
                      {bindings[0].toUpperCase()} {lesson > 0 ? "↙" : "↘"}
                      <br /> {bindings[1].toUpperCase()}{" "}
                      {lesson > 1 ? "↘" : "↙"} &nbsp; &nbsp;{" "}
                      {bindings[2].toUpperCase()} ↙
                    </>
                  )}
                  <br />
                  REG &nbsp; <b>BRN</b> &nbsp; MDH &nbsp; LET
                </div>
                {lesson === 0 ? (
                  <p>
                    Press <b>{seq ? "←" : bindings[0].toUpperCase()}</b> to go
                    left toward tracks 1–8.
                  </p>
                ) : lesson === 1 ? (
                  <p>
                    Press <b>{seq ? "→" : bindings[1].toUpperCase()}</b> to go
                    right toward tracks 5–8.
                  </p>
                ) : (
                  <p>
                    Correct! The last two switches are locked toward track 5
                    until more tracks open. Your switches stay set for the next
                    car.
                  </p>
                )}
                <button className="primary" onClick={close}>
                  {lesson === 2 ? "Finish" : "Leave practice"}
                </button>
              </>
            ) : panel === "credits" ? (
              <>
                <h2>Rolling stock</h2>
                <p>
                  Western Pacific GP7 No. 713 by Jesper Landin and EMD SD40 by
                  Heataker, via Sketchfab and Objaverse.
                </p>
                <p>
                  Boxcar, pressure tank car, covered hopper, gondola,
                  refrigerator car and log flatcar by vinish.dev.
                </p>
                <p>
                  Adapted under CC BY 4.0. Meshes and textures were optimized
                  for the yard, with custom finishes and lettering.
                </p>
                <p>
                  Ground and vegetation scans by Poly Haven. Trees by Daniel
                  Greenheck.
                </p>
                <button onClick={() => open("help")}>Back</button>
              </>
            ) : panel === "help" ? (
              <>
                <h2>How to play</h2>
                <p>
                  Match the code above each rolling car to the track at the
                  bottom. Each fork splits the remaining tracks in half.
                </p>
                <p>
                  F3 toggles the route trace. Follow the solid green line to the
                  first switch where it turns dashed red. That switch sends the
                  car off course. The line stops at the next car. The gold
                  outline marks the destination shown beside the hump.
                </p>
                <p>
                  {seq
                    ? "The gold circle follows one car until you set or pass its last switch. ← and → choose a direction. If a car ahead is using the switch, your choice takes effect when it clears. ↑ and ↓ move the circle without changing the route."
                    : "In individual mode, press the key on a switch or click it to flip its arrow. Dark switches are locked."}{" "}
                  Change modes in Settings.
                </p>
                <p>
                  Clocks show the next pickup. A full track forces a diversion.{" "}
                  {data?.StrikeLimit} avoidable mistakes in a row end the shift.
                  Sort {data?.LevelSize} correctly to level up.
                </p>
                <p>
                  Scroll to zoom, drag to rotate, Home to reset. Space or Esc
                  pauses and saves.
                </p>
                <button className="primary" onClick={() => teach(0)}>
                  Practice a route
                </button>
                <button onClick={() => open("credits")}>Asset credits</button>
                <button onClick={close}>Got it</button>
              </>
            ) : mode === "over" ? (
              <>
                <h2>Shift complete</h2>
                <h3>{y?.Score.toLocaleString()} points</h3>
                <p>
                  Level {y?.Level} · {y?.Sorted} sorted · {y?.Mistakes} mistakes
                  · {y?.ForcedCount} forced
                </p>
                <button
                  className="primary"
                  onClick={() => transition("Loading high scores…", "menu")}
                >
                  High scores
                </button>
              </>
            ) : (
              <>
                <h2>Paused</h2>
                <p>{data?.Profile} · Shift saved</p>
                <button className="primary" onClick={() => send("resume")}>
                  Continue
                </button>
                <button onClick={() => open("settings")}>Settings</button>
                <button
                  onClick={() =>
                    transition("Saving and returning to menu…", "menu")
                  }
                >
                  Save and return to menu
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("app")!).render(<App />);
