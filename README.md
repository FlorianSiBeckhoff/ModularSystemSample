# ModularSystemSample

Base code for a modular machine. The machine and every module run on PackML.
Not every machine has every module: one list decides what is installed.

**New here? Start with [Configure your machine](docs/configure-your-machine.md).** It explains step by
step how to run the sample, build your own modules and choose what a machine has.

## How it works

```
   HMI  <-->  Hmi (global variables)
                  |
            MachineManager          PackML state machine of the machine
             |    |    |
          Infeed  ...  Outfeed      PackML state machine of each module
```

- **Commands go down.** The operator commands the machine, the machine commands all installed modules.
  A state of the machine is complete when all modules have arrived in the next state. A module that has
  aborted alone is left out.
- **Reports go up.** A module never changes the machine itself. It raises an event or sets a request:

| In the module                            | Reaction of the machine                              |
|------------------------------------------|------------------------------------------------------|
| `RaiseEvent(Module, ...)`, `Critical`    | Abort                                                |
| `RaiseEvent(Module, ...)`, `Error`       | None: only this module aborts, the machine goes on   |
| `Module.StopRequest := TRUE;`            | Stop                                                 |
| `Module.HoldRequest := TRUE;`            | Hold, the operator has to continue                   |
| `Module.SuspendRequest := TRUE;`         | Suspend, continues when the request is gone          |
| `Module.CompleteRequest := TRUE;`        | Complete                                             |

- **Production:** all modules follow the machine.
- **Manual / Maintenance:** start the machine, then operate each module from the HMI.
  Stop and Abort of the machine still act on all modules. The mode can only be changed while Stopped or Aborted.

## Building blocks

```
CyclicObject            interface with one method: Cyclic
  ComponentBase         + Register: calls the Cyclic of everything registered to it
    Belt, Cylinder ...  components
    PackMLModule        + PackML, every state is a method
      InfeedModule ...  modules: override only the states they need
      MachineManager    the machine itself
```

`MAIN` calls `HmiExchange`, `Manager.Cyclic()` and `UpdateEvents`. All modules and components are called
automatically because they are registered:

```
Manager.Register(Infeed);       // in MAIN:                     machine -> module
Register(InfeedBelt);           // in InfeedModule.Initialize:  module  -> component
```

- Modules can also be registered to other modules. They still follow the machine, and run only if
  the module above them is installed.
- If a module is not installed, its components are not called either.

### States

| Method                                                               | Returns | Is called              |
|----------------------------------------------------------------------|---------|------------------------|
| `Aborting` `Clearing` `Stopping` `Resetting` `Starting` `Completing` `Holding` `Unholding` `Suspending` `Unsuspending` | TRUE = work is done, go to the next state | in this state |
| `Aborted` `Stopped` `Idle` `Execute` `Completed` `Held` `Suspended`   | nothing | in this state          |
| `Monitoring`                                                         | nothing | always, in every state |
| `Initialize`                                                         | nothing | once at start-up       |

A state that is not overridden is simply passed through.
Declare timers in the block and not in a method: a method forgets its variables after every call.

## Where to find what

| Folder       | Content                                                                       |
|--------------|-------------------------------------------------------------------------------|
| `MAIN`       | Registers the modules and calls the machine                                   |
| `Machine`    | `MachineConfig` (installed modules), `MachineData` (global variables), `MachineManager` |
| `Modules`    | One block per module. Infeed and Outfeed are examples                         |
| `Components` | Parts that several modules use. Belt and Cylinder are examples                   |
| `DUT`        | Data types: `ModuleId` (module numbers), `PackMLUnit`, `HmiUnit`, `TraceLevel` |
| `HMI`        | `Hmi` (everything the HMI can see), `HmiExchange`                             |
| `_Internal`  | Base code, normally no need to open it                                        |

## Add a module

See [Configure your machine](docs/configure-your-machine.md#5-build-your-first-module).

## Add a component

1. Create a block that extends `ComponentBase` and has a method `Cyclic`. First line: `SUPER^.Cyclic();`
2. Declare it in the module and register it in the method `Initialize` of the module.

## HMI

- `Hmi.Machine` and `Hmi.Modules[1..20]` all have the same structure: one screen template fits all.
- Hide a module with `Hmi.Modules[n].Installed`.
- `Hmi.Modules[n].LeftOut`: this module has aborted alone. Its buttons are active, so it can be restarted.
- Buttons: `StartPressed`, `StopPressed`, `ResetPressed`. Or write `StateCommand` / `ModeCommand`.
- Values that only one module has go into `Hmi` as well, e.g. `Hmi.InfeedPartCount`.
- `PackTags` holds the PackML standard data for line control or MES (OPC UA).

## Events

```
RaiseEvent(Module,  TC_EVENTS.MachineEvents.BeltOverload);      // in a module
RaiseEvent(Machine, TC_EVENTS.MachineEvents.AirPressureLow);    // in MAIN
```

- The list of events is `Events_Machine.tmc` (SYSTEM / Type System). Keep this file.
- The severity decides: `Critical` aborts the whole machine, `Error` only this module, everything else is only
  shown. An event of the machine itself (`RaiseEvent(Machine, ...)`) aborts everything in both cases.
- How to add an event: [Create your own events](docs/configure-your-machine.md#6-create-your-own-events).
- `SetFault(Module, 'Text')` aborts only this module with a free text, `SetFault(Machine, 'Text')` everything.
  Prefer an event.

## Trace

Trace is for the programmer, events are for the operator.

```
Trace('Infeed', 'Part arrived',  TraceLevel.Message);
Trace('Infeed', 'Belt is slow',  TraceLevel.Warning);
Trace('Infeed', 'Belt is stuck', TraceLevel.Error);
```

- Goes to the TwinCAT event logger. The start-up of each module, `SetFault`, rejected
  mode changes and modules that are left out are traced automatically.
- `TraceSettings.MaxPerCycle` (default 30) limits how many traces are sent in one PLC cycle, for all
  modules together. The rest is dropped and counted in `TraceSettings.Dropped`. 0 switches trace off.
- The limit also drops errors. Call `Trace` once when something happens, not in every cycle.
- The event itself is defined in `Events_Trace.tmc` (SYSTEM / Type System). Keep this file.
