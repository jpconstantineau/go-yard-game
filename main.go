package main

import (
	"embed"
	"log"
	"os"
	"path/filepath"

	"github.com/wailsapp/wails/v3/pkg/application"
	_ "modernc.org/sqlite"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	dir, err := os.UserConfigDir()
	if err != nil {
		log.Fatal(err)
	}
	dir = filepath.Join(dir, "Yardmaster")
	if home := os.Getenv("YARDMASTER_HOME"); home != "" {
		dir = home
	}
	if err = os.MkdirAll(dir, 0700); err != nil {
		log.Fatal(err)
	}
	game, err := openGame(dir)
	if err != nil {
		log.Fatal(err)
	}
	app := application.New(application.Options{
		Name:       "Yardmaster",
		Services:   []application.Service{application.NewService(game)},
		Assets:     application.AssetOptions{Handler: application.AssetFileServerFS(assets)},
		OnShutdown: game.close,
		Windows: application.WindowsOptions{
			WebviewUserDataPath:   filepath.Join(dir, "WebView"),
			AdditionalBrowserArgs: []string{"--autoplay-policy=no-user-gesture-required"},
		},
	})
	app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            "Yardmaster",
		StartState:       application.WindowStateMaximised,
		Width:            1440,
		Height:           900,
		MinWidth:         960,
		MinHeight:        650,
		BackgroundColour: application.NewRGB(20, 25, 25),
		URL:              "/",
	})
	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
