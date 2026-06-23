package models

import "encoding/json"

type Message struct {
	Type    string          `json:"type"`
	BoardID string          `json:"boardId"`
	Data    json.RawMessage `json:"data"`
	Meta    Metadata        `json:"meta"`
}

type Metadata struct {
	ServerID string `json:"serverId"`
	ClientID string `json:"clientId"`
}
