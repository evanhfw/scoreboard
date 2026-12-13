package ingestion

import (
	"context"
	"time"

	goredis "github.com/redis/go-redis/v9"
)

// LeaderElector ensures only one API replica actively runs ingestion at a time.
type LeaderElector interface {
	AcquireOrRenew(ctx context.Context) (bool, error)
	Release(ctx context.Context) error
}

const defaultLeaderKey = "rondo:ingestion:leader"

var renewLeaderScript = goredis.NewScript(`
if redis.call("GET", KEYS[1]) == ARGV[1] then
	return redis.call("PEXPIRE", KEYS[1], ARGV[2])
end
if redis.call("SET", KEYS[1], ARGV[1], "NX", "PX", ARGV[2]) then
	return 1
end
return 0
`)

var releaseLeaderScript = goredis.NewScript(`
if redis.call("GET", KEYS[1]) == ARGV[1] then
	return redis.call("DEL", KEYS[1])
end
return 0
`)

// RedisLeaderLock coordinates single-active-poller failover across replicas.
type RedisLeaderLock struct {
	rdb        *goredis.Client
	key        string
	instanceID string
	ttl        time.Duration
}

// NewRedisLeaderLock creates a Redis-backed leader lease.
func NewRedisLeaderLock(rdb *goredis.Client, instanceID string, ttl time.Duration) *RedisLeaderLock {
	if ttl <= 0 {
		ttl = 45 * time.Second
	}
	return &RedisLeaderLock{
		rdb:        rdb,
		key:        defaultLeaderKey,
		instanceID: instanceID,
		ttl:        ttl,
	}
}

// AcquireOrRenew claims or extends the leader lease for this instance.
func (l *RedisLeaderLock) AcquireOrRenew(ctx context.Context) (bool, error) {
	if l == nil || l.rdb == nil {
		return true, nil
	}
	res, err := renewLeaderScript.Run(ctx, l.rdb, []string{l.key}, l.instanceID, l.ttl.Milliseconds()).Int()
	if err != nil {
		return false, err
	}
	return res == 1, nil
}

// Release gives up leadership on graceful shutdown so a standby replica can take over immediately.
func (l *RedisLeaderLock) Release(ctx context.Context) error {
	if l == nil || l.rdb == nil {
		return nil
	}
	return releaseLeaderScript.Run(ctx, l.rdb, []string{l.key}, l.instanceID).Err()
}
