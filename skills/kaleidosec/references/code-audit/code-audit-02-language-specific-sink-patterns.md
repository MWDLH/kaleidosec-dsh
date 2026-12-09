# Code Audit Capability: Finding Sinks

> Apply [../module-continuity.md](../module-continuity.md). Inherit the engagement, parent path, current capability, evidence, authorization profile, and module stack.

## The judgement, not the catalogue

Do not search for "vulnerable" or "dangerous". Search for the call that turns data into an operation.

**Work from the entry, not from the sink.** A sink is only interesting if user-controlled data reaches it
without a validator that holds. Order:

1. List entry points: request handlers, job consumers, CLI args, file/upload readers, message subscribers.
2. Trace each input forward until it reaches an operation: query, exec, file open, template render, HTTP client, deserialize.
3. At each hop ask: is it validated, encoded, parameterised, or allow-listed? Which of those can be bypassed with the identity at hand?
4. Only then open that language's section below for the specific default that decides the answer.

**Stop conditions**: no path from entry to sink · validator holds under every reachable identity · sink
requires data the attacker cannot control. Park with the reason instead of grepping more.

## Default-safe vs default-unsafe

A grep finds the call; it cannot tell you whether the call is safe out of the box. That distinction is the
reason this card exists:

| Stack | Safe by default | Unsafe by default |
|---|---|---|
| Java | `PreparedStatement` with bound parameters | `Statement` string concatenation; `DocumentBuilderFactory` / `SAXParserFactory` (external entities on unless disabled); `ObjectInputStream.readObject` |
| PHP | `PDO` with real prepared statements | `unserialize`; `eval`; `assert` before 8; `preg_replace` with `/e` before 7; `include` with a variable path |
| Python | `yaml.safe_load`; parameterised DB-API | `yaml.load`; `pickle.loads`; `subprocess(..., shell=True)`; f-string into SQL |
| JavaScript | `textContent`; `child_process.execFile` | `innerHTML`; `child_process.exec`; `eval` / `new Function`; recursive `merge` without `__proto__` filtering |
| Go | `html/template` (auto-escapes) | `text/template` with user-controlled content; `fmt.Sprintf` into SQL; `os/exec` with unsanitised args |
| .NET | `XmlReader` with `DtdProcessing.Prohibit`; parameterised `SqlCommand` | `BinaryFormatter`; `Json.NET` with `TypeNameHandling.All`; `XmlDocument.Load` without `XmlResolver = null` |

## Quick sweeps

These are cheap first passes, not findings. A hit is a lead to trace, never a result.

```bash
# Java
grep -rn "readObject\|ObjectInputStream\|Runtime.getRuntime()\|ProcessBuilder" --include="*.java"
grep -rn "DocumentBuilderFactory\|SAXParserFactory\|XMLInputFactory" --include="*.java"
grep -rn "InitialContext.lookup\|\.exec(" --include="*.java"
# PHP
grep -rn "unserialize\|eval\|shell_exec\|system(" --include="*.php"
grep -rn "include\|require" --include="*.php" | grep '\$'
# Python
grep -rn "pickle.loads\|pickle.load\|yaml.load(" --include="*.py" | grep -v "safe_load"
grep -rn "subprocess.*shell=True\|os\.system\|eval(" --include="*.py"
# JavaScript
grep -rn "child_process\.exec\|\.execSync\|eval(" --include="*.js"
grep -rn "\.merge\|Object\.assign" --include="*.js"
# Go / C#
grep -rn "exec.Command\|fmt.Sprintf(.*Query\|Process.Start" --include="*.go" --include="*.cs"
```

---

## Card Exit

Classify the result, update evidence and attempted methods, record capability or risk changes, identify affected paths, and apply the return contract in [../module-continuity.md](../module-continuity.md).
