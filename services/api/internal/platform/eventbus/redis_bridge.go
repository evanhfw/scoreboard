package eventbus

import (
	"context"
	"encoding/json"
	"log/slog"

	goredis "github.com/redis/go-redis/v9"
)

const DefaultRedisChannel = "rondo:events:v1"

type wireEnvelope struct {
	Origin string              `json:"origin"`
	Kind   string              `json:"kind"` // "event" or "state"
	Event  *MatchEventOccurred `json:"event,omitempty"`
	State  *MatchStateUpdated  `json:"state,omitempty"`
}

// RedisBridge distributes committed bus updates across API replicas via Redis Pub/Sub.
type RedisBridge struct {
	rdb        *goredis.Client
	bus        *Bus
	channel    string
	instanceID string
	log        *slog.Logger
}

// NewRedisBridge creates a bridge between a local Bus and Redis Pub/Sub.
func NewRedisBridge(rdb *goredis.Client, bus *Bus, channel, instanceID string, log *slog.Logger) *RedisBridge {
	if channel == "" {
		channel = DefaultRedisChannel
	}
	if log == nil {
		log = slog.Default()
	}
	return &RedisBridge{
		rdb:        rdb,
		bus:        bus,
		channel:    channel,
		instanceID: instanceID,
		log:        log,
	}
}

// PublishEvent publishes to the local bus and fans out to other replicas via Redis.
func (rb *RedisBridge) PublishEvent(ev MatchEventOccurred) {
	if rb.bus != nil {
		rb.bus.PublishEvent(ev)
	}
	rb.publishRemote(wireEnvelope{Origin: rb.instanceID, Kind: "event", Event: &ev})
}

// PublishState publishes to the local bus and fans out to other replicas via Redis.
func (rb *RedisBridge) PublishState(st MatchStateUpdated) {
	if rb.bus != nil {
		rb.bus.PublishState(st)
	}
	rb.publishRemote(wireEnvelope{Origin: rb.instanceID, Kind: "state", State: &st})
}

func (rb *RedisBridge) publishRemote(env wireEnvelope) {
	if rb.rdb == nil {
		return
	}
	raw, err := json.Marshal(env)
	if err != nil {
		return
	}
	if err := rb.rdb.Publish(context.Background(), rb.channel, raw).Err(); err != nil {
		rb.log.Warn("eventbus_redis_publish_failed", "err", err)
	}
}

// Run subscribes to Redis Pub/Sub and replays remote replica events onto the local bus.
func (rb *RedisBridge) Run(ctx context.Context) error {
	if rb.rdb == nil || rb.bus == nil {
		<-ctx.Done()
		return nil
	}
	sub := rb.rdb.Subscribe(ctx, rb.channel)
	defer func() { _ = sub.Close() }()

	if _, err := sub.Receive(ctx); err != nil {
		return err
	}
	ch := sub.Channel()
	for {
		select {
		case <-ctx.Done():
			return nil
		case msg, ok := <-ch:
			if !ok {
				return nil
			}
			var env wireEnvelope
			if err := json.Unmarshal([]byte(msg.Payload), &env); err != nil {
				continue
			}
			if env.Origin != "" && env.Origin == rb.instanceID {
				continue
			}
			switch env.Kind {
			case "event":
				if env.Event != nil {
					rb.bus.PublishEvent(*env.Event)
				}
			case "state":
				if env.State != nil {
					rb.bus.PublishState(*env.State)
				}
			}
		}
	}
}
