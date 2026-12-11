# Rules for this project

## Every code change includes the documentation

Whenever you change the PLC code, update the documentation in the same piece of work, before you
report that you are done. If nothing in it is affected, say so.

The documentation is one page: `docs/index.html`. `README.md` is only the entrance to it. Do not create a
second version of the same text.

Search both for every name you changed, added, renamed or removed, and check in `docs/index.html`:

| Changed                                               | Section (id)                                             |
|-------------------------------------------------------|----------------------------------------------------------|
| How machine and modules work together                 | `how-it-works`, `plan`                                   |
| `MachineConfig`                                       | `choose`                                                 |
| `ModuleId`, `MAIN`, `ModuleTemplate`, `Cylinder`      | `build`                                                  |
| `RaiseEvent`, `Events_Machine.tmc`, `SetFault`        | `events`: text, table, the diagram and the stack lights  |
| Folders, states, base blocks, `Hmi`, trace            | `folders`, `states`, `blocks`, `hmi`, `trace`            |
| New behaviour, or something new that can go wrong     | `trouble`                                                |
| Something from "What is not included yet" is finished | Remove it from `missing`                                 |
| Tested on a controller                                | The note at the top, and the last line of `README.md`    |

The page has to stay one file that works without internet: no external fonts, scripts or pictures.

Code in the documentation has to compile. The readers come from Rockwell: short sentences, no OOP terms
without an explanation.

## Names

The step variable of a sequence is called `SequenceStep`, in the code and in the documentation. (`Module.Step`
is something else: the base code sets it back to 0 whenever the state changes.)
