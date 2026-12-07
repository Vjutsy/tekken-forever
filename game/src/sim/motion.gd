class_name Motion
extends RefCounted
## Detects motion inputs (quarter circles, dragon punch) in an input history.
## History entries are packed `numpad | buttons` ints, newest last.

const QCF := [2, 3, 6]
const QCB := [2, 1, 4]
const DP := [6, 2, 3]

const SEQS := {
	"qcf": QCF,
	"qcb": QCB,
	"dp": DP,
}


## True if `seq` appears in order inside the last `window` entries of `history`.
## The final direction of the motion must be held within the last few frames,
## so an old motion does not fire a special much later.
static func matches(history: Array, seq: Array, window: int, last_within := 6) -> bool:
	var n := history.size()
	if n == 0:
		return false
	var idx := seq.size() - 1
	var i := n - 1
	var limit := maxi(0, n - window)
	var first_hit := -1
	while i >= limit and idx >= 0:
		if (int(history[i]) & InputBits.DIR_MASK) == seq[idx]:
			if first_hit < 0:
				first_hit = i
			idx -= 1
		i -= 1
	if idx >= 0:
		return false
	return n - 1 - first_hit < last_within


static func matches_name(history: Array, motion_name: String, window: int) -> bool:
	return matches(history, SEQS[motion_name], window)
