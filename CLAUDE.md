# Rules for this project

## Every code change includes the documentation

Whenever you change the PLC code, update the documentation in the same piece of work, before you
report that you are done. If nothing in it is affected, say so.

Search `README.md` and `docs/` for every name you changed, added, renamed or removed, and check:

| Changed                                                  | Update                                                        |
|----------------------------------------------------------|---------------------------------------------------------------|
| Base blocks, PackML, states, requests, trace, folders    | `README.md`                                                   |
| `MachineConfig`, `ModuleId`, `MAIN`, `ModuleTemplate`, sample modules, `Cylinder`, `Hmi`, `RaiseEvent`, `Events_Machine.tmc` | `docs/configure-your-machine.md` |
| New behaviour, or something new that can go wrong        | The chapter "When something does not work"                     |
| Something from "What is not included yet" is finished    | Remove it from that chapter                                   |
| Tested on a controller                                   | The status note at the top of `docs/configure-your-machine.md` |

Code in the documentation has to compile. The readers come from Rockwell: short sentences, no OOP terms
without an explanation.
