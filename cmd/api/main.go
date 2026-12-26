package main

import (
	"log/slog"
	"net/http"
	"os"

	"rest-api/internal/adapter/httpapi"
	"rest-api/internal/adapter/memory"
	"rest-api/internal/usecase"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))

	items := usecase.NewItemService(memory.NewItemRepo())
	auth := usecase.NewAuthService(memory.NewUserRepo(), os.Getenv("AUTH_SECRET"))
	srv := httpapi.NewServer(items, auth)
	addr := os.Getenv("ADDR")
	if addr == "" {
		addr = ":8000"
	}
	slog.Info("server starting", "addr", addr)
	if err := http.ListenAndServe(addr, srv.Handler()); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}
