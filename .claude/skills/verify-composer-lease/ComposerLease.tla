---------------------------- MODULE ComposerLease ----------------------------
EXTENDS Naturals, Sequences
CONSTANTS LockModes, Cases, AllowExpiry, Interleavings, Mutation
VARIABLES locked, scenario, text, mark, lease, lock, tab, events, move, edit,
          handed, lostEdit, unrestricted
vars == <<locked, scenario, text, mark, lease, lock, tab, events, move, edit,
          handed, lostEdit, unrestricted>>
Tabs == {1, 2}
Other(t) == 3-t
Keys == {"old", "new"}
Original == <<1>>
\* 2 is a newly typed copy of character 1. Only the oracle distinguishes them.
Prefix(v) == v # <<>> /\ Head(v) \in {1, 2}
Chars(v) == {v[i] : i \in 1..Len(v)}
Quoted == scenario = "quote"
Movable == scenario \in {"move", "quote"}
EditCase == scenario \in {"append", "retype", "edit"}
\* Workload bounds, not changes to the store. The findings opt back into
\* timings left out of the main run; the invariant oracles never consult them.
CanEdit(t) == "editDuringAck" \in Interleavings \/ tab[Other(t)].pc # "writeAck"
Idle(t) == tab[t].pc \in {"idle", "wait", "done"}
Free(k) == lock[k] = 0
Keep == UNCHANGED <<locked, scenario>>
Take(t,k) == Keep /\ lock' = [lock EXCEPT ![k] = IF locked THEN t ELSE 0]
Release(k) == Keep /\ lock' = [lock EXCEPT ![k] = 0]
Notice(t,k) == Keep /\ events' = events \cup {<<Other(t), k>>}
PC(t,p) == Keep /\ tab' = [tab EXCEPT ![t].pc = p]
LeaseOK(k) == lease[k] = 0 \/ Mutation = "ignoreLease"

Init ==
  /\ locked \in LockModes /\ scenario \in Cases
  /\ text \in {[k \in Keys |-> IF k = "old" THEN Original ELSE <<>>],
                [k \in Keys |-> IF k = "old" THEN Original ELSE <<4>>]}
  /\ mark = IF Quoted THEN {"old"} ELSE {}
  /\ lease = [k \in Keys |-> 0] /\ lock = lease
  /\ tab = [t \in Tabs |-> [pc |-> "idle", k |-> "old", local |-> mark,
                             edited |-> FALSE, result |-> <<>>]]
  /\ events = {} /\ move = "ready" /\ edit = 0 /\ handed = {}
  /\ lostEdit = FALSE /\ unrestricted = FALSE

\* Composer.send -> underSendLock -> claim: check the lease BEFORE refreshing.
\* Refused attempts have no handoff; an idle tab can try again later.
StartClaim(t,k) ==
  /\ tab[t].pc = "idle" /\ Free(k) /\ LeaseOK(k)
  /\ k = "old" \/ Movable
  /\ Take(t,k) /\ tab' = [tab EXCEPT ![t].k = k, ![t].pc = "read"]
  /\ UNCHANGED <<text, mark, lease, events, move, edit, handed, lostEdit, unrestricted>>

\* refresh/read: the successful send in this finite workload names Original.
\* Text and adoption of a persisted mark are separate storage observations.
ReadClaim(t) ==
  LET k == tab[t].k IN
  /\ tab[t].pc = "read"
  /\ IF text[k] = Original THEN PC(t,"adopt") /\ UNCHANGED lock
     ELSE PC(t,"idle") /\ Release(k)
  /\ UNCHANGED <<text, mark, lease, events, move, edit, handed, lostEdit, unrestricted>>
Adopt(t) ==
  LET k == tab[t].k IN
  /\ Keep /\ tab[t].pc = "adopt"
  /\ tab' = [tab EXCEPT ![t].local = @ \cup ({k} \cap mark), ![t].pc = "check"]
  /\ UNCHANGED <<text, mark, lease, lock, events, move, edit, handed, lostEdit, unrestricted>>

\* begin checks again. Its following setItem is NOT a compare-and-swap.
CheckLease(t) ==
  LET k == tab[t].k IN
  /\ tab[t].pc = "check"
  /\ IF LeaseOK(k) THEN PC(t,"publish") /\ UNCHANGED lock
     ELSE PC(t,"idle") /\ Release(k)
  /\ UNCHANGED <<text, mark, lease, events, move, edit, handed, lostEdit, unrestricted>>
Publish(t) ==
  LET k == tab[t].k IN
  /\ tab[t].pc = "publish" /\ lease' = [lease EXCEPT ![k] = t]
  /\ PC(t,"send") /\ Notice(t,k)
  /\ UNCHANGED <<text, mark, lock, move, edit, handed, lostEdit, unrestricted>>
Handoff(t) ==
  LET k == tab[t].k
      agentOnly == k \in (tab[t].local \cup mark) /\ Mutation # "omitRestriction"
  IN
  /\ tab[t].pc = "send" /\ PC(t,"wait") /\ Release(k)
  /\ handed' = handed \cup {t}
  /\ unrestricted' = (unrestricted \/ (Quoted /\ ~agentOnly))
  /\ UNCHANGED <<text, mark, lease, events, move, edit, lostEdit>>

\* sendLease after the TTL: reads see null, not necessarily a physical removal.
\* Limit expiry to a tab that abandoned its outstanding request: no delayed ack.
Expire(t) ==
  LET k == tab[t].k IN
  /\ AllowExpiry /\ tab[t].pc = "wait" /\ lease[k] = t
  /\ lease' = [lease EXCEPT ![k] = 0] /\ PC(t,"gone")
  /\ UNCHANGED <<text, mark, lock, events, move, edit, handed, lostEdit, unrestricted>>

\* Other-page storage event (or lease timer refresh): rereads current values,
\* not the historical event.newValue. Same-tab callbacks do not interrupt a turn.
Deliver(t,k) ==
  /\ Keep /\ Idle(t) /\ <<t,k>> \in events /\ events' = events \ {<<t,k>>}
  /\ tab' = [tab EXCEPT ![t].local = IF text[k] = <<>> THEN @ \ {k} ELSE @ \cup ({k} \cap mark),
                        ![t].edited = @ \/ (tab[t].pc = "wait" /\ tab[t].k = k /\ ~Prefix(text[k]))]
  /\ UNCHANGED <<text, mark, lease, lock, move, edit, handed, lostEdit, unrestricted>>

\* One box edit after a handoff: append a character, or clear then retype
\* the same bytes in a later turn. Editor t may itself be the pending sender.
EditBox(t) ==
  LET k == "old" IN
  /\ EditCase /\ Idle(t) /\ CanEdit(t) /\ handed # {} /\ edit = 0 /\ text[k] = Original
  /\ \E op \in {"append","clear"} :
       /\ scenario = "edit" \/ (op = "append") = (scenario = "append")
       /\ scenario = "edit" \/ scenario = "retype" \/ tab[t].pc = "wait"
       /\ text' = [text EXCEPT ![k] = IF op = "append" THEN Append(@,3) ELSE <<>>]
       /\ edit' = IF op = "append" THEN 3 ELSE t
       /\ tab' = [tab EXCEPT ![t].edited = @ \/ (op = "clear" /\ tab[t].pc = "wait")]
  /\ Notice(t,k)
  /\ UNCHANGED <<mark, lease, lock, move, handed, lostEdit, unrestricted>>
Retype(t) ==
  /\ edit = t /\ Idle(t) /\ CanEdit(t) /\ text["old"] = <<>>
  /\ "retypeBeforeRefresh" \in Interleavings \/ tab[Other(t)].pc # "wait" \/ tab[Other(t)].edited
  /\ text' = [text EXCEPT !["old"] = <<2>>] /\ edit' = 3 /\ Notice(t,"old")
  /\ UNCHANGED <<tab, mark, lease, lock, move, handed, lostEdit, unrestricted>>

\* Promise.then(settle): refresh the draft, decide what to keep, then set().
\* Another process may edit between the getItem and setItem/removeItem.
ReadAck(t) ==
  LET v == text[tab[t].k] IN
  /\ Keep /\ tab[t].pc = "wait"
  /\ ~Quoted
  /\ scenario # "retype" \/ edit = 3
  /\ tab' = [tab EXCEPT ![t].pc = "writeAck",
                        ![t].result = IF Mutation = "clearAll" THEN <<>>
                                      ELSE IF tab[t].edited \/ ~Prefix(v) THEN v ELSE Tail(v)]
  /\ UNCHANGED <<text, mark, lease, lock, events, move, edit, handed, lostEdit, unrestricted>>
WriteAck(t) ==
  LET k == tab[t].k IN
  /\ tab[t].pc = "writeAck" /\ text' = [text EXCEPT ![k] = tab[t].result]
  /\ lostEdit' = (lostEdit \/ ~((Chars(text[k]) \cap {2,3}) \subseteq Chars(tab[t].result)))
  /\ PC(t,"ackMark") /\ Notice(t,k)
  /\ UNCHANGED <<mark, lease, lock, move, edit, handed, unrestricted>>
AckMark(t) ==
  LET k == tab[t].k IN
  /\ Keep /\ tab[t].pc = "ackMark"
  /\ mark' = IF tab[t].result = <<>> THEN mark \ {k} ELSE mark
  /\ tab' = [tab EXCEPT ![t].pc = "end", ![t].local = IF tab[t].result = <<>> THEN @ \ {k} ELSE @]
  /\ UNCHANGED <<text, lease, lock, events, move, edit, handed, lostEdit, unrestricted>>
End(t) ==
  LET k == tab[t].k IN
  /\ tab[t].pc = "end" /\ PC(t,"done") /\ lease' = [lease EXCEPT ![k] = 0]
  /\ "endDuringMove" \in Interleavings \/ k # "old" \/ tab[Other(t)].pc \notin {"destination","moveLease"}
  /\ Notice(t,k)
  /\ UNCHANGED <<text, mark, lock, move, edit, handed, lostEdit, unrestricted>>

\* carryPaneState takes ONLY the source key's lock. move refreshes both keys,
\* then uses its cached source text but reads the source LEASE from storage again.
StartMove(t) ==
  /\ Movable /\ move = "ready" /\ tab[t].pc = "idle" /\ Free("old")
  /\ text["old"] = Original
  /\ Take(t,"old") /\ move' = "moving" /\ PC(t,"destination")
  /\ UNCHANGED <<text, mark, lease, events, edit, handed, lostEdit, unrestricted>>
ReadDestination(t) ==
  /\ tab[t].pc = "destination"
  /\ IF text["new"] = <<>> THEN PC(t,"moveLease") /\ UNCHANGED <<move,lock>>
     ELSE PC(t,"idle") /\ move' = "done" /\ Release("old")
  /\ UNCHANGED <<text, mark, lease, events, edit, handed, lostEdit, unrestricted>>
CheckMove(t) ==
  /\ tab[t].pc = "moveLease"
  /\ IF lease["old"] = 0 THEN PC(t,"moveMark") /\ UNCHANGED <<move,lock>>
     ELSE PC(t,"idle") /\ move' = "done" /\ Release("old")
  /\ UNCHANGED <<text, mark, lease, events, edit, handed, lostEdit, unrestricted>>
MoveMark(t) ==
  /\ tab[t].pc = "moveMark" /\ PC(t,"copy")
  /\ mark' = IF "old" \in (tab[t].local \cup mark) THEN mark \cup {"new"} ELSE mark
  /\ UNCHANGED <<text, lease, lock, events, move, edit, handed, lostEdit, unrestricted>>
Copy(t) ==
  /\ tab[t].pc = "copy" /\ text' = [text EXCEPT !["new"] = Original]
  /\ PC(t,"clear") /\ Notice(t,"new")
  /\ UNCHANGED <<mark, lease, lock, move, edit, handed, lostEdit, unrestricted>>
Clear(t) ==
  /\ tab[t].pc = "clear" /\ PC(t,"finishMove")
  /\ text' = IF Mutation = "keepSource" THEN text ELSE [text EXCEPT !["old"] = <<>>]
  /\ Notice(t,"old")
  /\ UNCHANGED <<mark, lease, lock, move, edit, handed, lostEdit, unrestricted>>
FinishMove(t) ==
  /\ tab[t].pc = "finishMove" /\ move' = "done" /\ Release("old")
  /\ mark' = mark \ {"old"}
  /\ tab' = [tab EXCEPT ![t].pc = "idle", ![t].local = (@ \ {"old"}) \cup (mark \cap {"new"})]
  /\ UNCHANGED <<text, lease, events, edit, handed, lostEdit, unrestricted>>

Next ==
  \/ \E t \in Tabs, k \in Keys : StartClaim(t,k) \/ Deliver(t,k)
  \/ \E t \in Tabs : ReadClaim(t) \/ Adopt(t) \/ CheckLease(t) \/ Publish(t) \/ Handoff(t)
                     \/ Expire(t) \/ EditBox(t) \/ Retype(t)
                     \/ ReadAck(t) \/ WriteAck(t) \/ AckMark(t) \/ End(t)
                     \/ StartMove(t) \/ ReadDestination(t) \/ CheckMove(t) \/ MoveMark(t) \/ Copy(t) \/ Clear(t) \/ FinishMove(t)
Spec == Init /\ [][Next]_vars

SentAtMostOnce == handed # Tabs
AckRemovesOnlySent == ~lostEdit
AgentOnlyNeverToShell == ~unrestricted
MoveNeverDuplicates ==
  ~(text["old"] = Original /\ text["new"] = Original /\
    \A k \in Keys : Free(k) /\ lease[k] = 0)
=============================================================================
