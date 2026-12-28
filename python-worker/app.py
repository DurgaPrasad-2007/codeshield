"""Optional FastAPI Python AST Security Analyzer Worker for CodeShield."""

from __future__ import annotations

import ast
from typing import Literal

from fastapi import FastAPI
from pydantic import BaseModel, Field

app = FastAPI(title="CodeShield Python AST Worker", version="1.0.0")


class CodeFile(BaseModel):
    path: str = Field(min_length=1)
    content: str = Field(min_length=1)


class AnalyzeRequest(BaseModel):
    files: list[CodeFile] = Field(min_length=1, max_length=25)


class AstFinding(BaseModel):
    ruleId: str
    owaspCategory: str
    cweId: str
    title: str
    severity: Literal["critical", "high", "medium", "low"]
    confidence: Literal["high", "medium"]
    filePath: str
    lineNumber: int
    codeSnippet: str
    description: str
    fixSummary: str
    patchedSnippet: str
    engine: Literal["python-ast"] = "python-ast"


def _call_name(node: ast.expr) -> str:
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        parent = _call_name(node.value)
        return f"{parent}.{node.attr}" if parent else node.attr
    return ""


class PythonSecurityVisitor(ast.NodeVisitor):
    def __init__(self, file_path: str, lines: list[str]) -> None:
        self.file_path = file_path
        self.lines = lines
        self.findings: list[AstFinding] = []

    def _snippet(self, lineno: int) -> str:
        if 1 <= lineno <= len(self.lines):
            return self.lines[lineno - 1].strip()
        return ""

    def visit_Call(self, node: ast.Call) -> None:
        name = _call_name(node.func)

        if name.endswith("execute") and node.args:
            arg0 = node.args[0]
            if isinstance(arg0, (ast.JoinedStr, ast.BinOp)):
                self.findings.append(
                    AstFinding(
                        ruleId="CS-SQLI-001",
                        owaspCategory="A03:2021 Injection",
                        cweId="CWE-89",
                        title="AST-detected SQL query string formatting/concatenation",
                        severity="critical",
                        confidence="high",
                        filePath=self.file_path,
                        lineNumber=node.lineno,
                        codeSnippet=self._snippet(node.lineno),
                        description="Python AST detected f-string or binary concatenation passed directly to SQL execute().",
                        fixSummary="Use parameterized placeholders (%s or ?) with bound tuple parameters.",
                        patchedSnippet='cursor.execute("SELECT * FROM table WHERE id = %s", (record_id,))',
                    )
                )

        if name in {"subprocess.run", "subprocess.Popen", "subprocess.call"}:
            has_shell_true = any(
                kw.arg == "shell"
                and isinstance(kw.value, ast.Constant)
                and kw.value.value is True
                for kw in node.keywords
            )
            if has_shell_true:
                self.findings.append(
                    AstFinding(
                        ruleId="CS-CMDI-003",
                        owaspCategory="A03:2021 Injection",
                        cweId="CWE-78",
                        title="AST-detected subprocess invocation with shell=True",
                        severity="critical",
                        confidence="high",
                        filePath=self.file_path,
                        lineNumber=node.lineno,
                        codeSnippet=self._snippet(node.lineno),
                        description="Passing shell=True invokes /bin/sh or cmd.exe and enables command injection.",
                        fixSummary="Pass command tokens as a list with shell=False.",
                        patchedSnippet='subprocess.run(["cmd", safe_arg], shell=False, check=True)',
                    )
                )

        if name in {"eval", "exec", "pickle.loads"}:
            self.findings.append(
                AstFinding(
                    ruleId="CS-AST-DESER",
                    owaspCategory="A08:2021 Software & Data Integrity Failures",
                    cweId="CWE-502" if name == "pickle.loads" else "CWE-95",
                    title=f"AST-detected unsafe dynamic execution/deserialization ({name})",
                    severity="high",
                    confidence="high",
                    filePath=self.file_path,
                    lineNumber=node.lineno,
                    codeSnippet=self._snippet(node.lineno),
                    description=f"Calling {name}() on untrusted data risks arbitrary Python code execution.",
                    fixSummary="Use json.loads() or explicit typed schema validation instead.",
                    patchedSnippet="payload = json.loads(raw_data)",
                )
            )

        if name in {"hashlib.md5", "hashlib.sha1"}:
            self.findings.append(
                AstFinding(
                    ruleId="CS-CRYPTO-007",
                    owaspCategory="A02:2021 Cryptographic Failures",
                    cweId="CWE-328",
                    title=f"AST-detected broken digest ({name})",
                    severity="high",
                    confidence="high",
                    filePath=self.file_path,
                    lineNumber=node.lineno,
                    codeSnippet=self._snippet(node.lineno),
                    description="MD5 and SHA-1 are cryptographically weak for security-sensitive hashes.",
                    fixSummary="Use hashlib.sha256() or argon2-cffi for passwords.",
                    patchedSnippet="digest = hashlib.sha256(payload.encode()).hexdigest()",
                )
            )

        self.generic_visit(node)


def analyze_python_files(files: list[CodeFile]) -> list[AstFinding]:
    all_findings: list[AstFinding] = []
    for f in files:
        lines = f.content.splitlines()
        try:
            tree = ast.parse(f.content, filename=f.path)
        except SyntaxError:
            continue
        visitor = PythonSecurityVisitor(f.path, lines)
        visitor.visit(tree)
        all_findings.extend(visitor.findings)
    return all_findings


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "engine": "python-ast"}


@app.post("/analyze/python")
def analyze_python(req: AnalyzeRequest) -> dict[str, list[dict]]:
    findings = analyze_python_files(req.files)
    return {"findings": [item.model_dump() for item in findings]}
