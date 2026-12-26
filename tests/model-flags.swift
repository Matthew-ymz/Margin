import Foundation
@main struct Checks {
 static func main()throws{
    let baseline=try ModelChoice("","")
    precondition(baseline.keyParts.isEmpty && baseline.orcaArguments.isEmpty)
    let codex=try ModelChoice("gpt-6.3-astra","xhigh")
    let cli=try codex.cliArguments(for:"codex")
    precondition(codex.orcaArguments==["--model","gpt-6.3-astra","--effort","xhigh"])
    precondition(cli==["--model","gpt-6.3-astra","-c","model_reasoning_effort=\"xhigh\""])
    let agy=try ModelChoice("gemini-4-neon","high")
    let agyCLI=try agy.cliArguments(for:"antigravity")
    precondition(agyCLI==["--model","gemini-4-neon-high"])
    precondition(agy.orcaArguments==["--model","gemini-4-neon","--effort","high"])
    let other=try ModelChoice("gemini-4-neon","medium")
    precondition(agy.keyParts != other.keyParts)
    let buddy=try ModelChoice("hy4std","high")
    let buddyCLI=try buddy.cliArguments(for:"codebuddy")
    precondition(buddyCLI==["--model","hy4std","--effort","high"])
    precondition((try? ModelChoice("","max"))==nil)
    precondition((try? ModelChoice("--bad",""))==nil)
    print("Default, 3 provider CLI formats, Orca launch flags and session-key isolation OK")
 }
}
