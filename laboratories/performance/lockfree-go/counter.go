package lockfree

import (
	"sync"
	"sync/atomic"
)

type MutexCounter struct {
	mu  sync.Mutex
	val int64
}

func (c *MutexCounter) Inc() {
	c.mu.Lock()
	c.val++
	c.mu.Unlock()
}

type AtomicCounter struct {
	val atomic.Int64
}

func (c *AtomicCounter) Inc() {
	c.val.Add(1)
}

func (c *AtomicCounter) Load() int64 {
	return c.val.Load()
}
