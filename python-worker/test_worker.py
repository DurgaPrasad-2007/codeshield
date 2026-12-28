from app import CodeFile, analyze_python_files


def test_detects_fstring_sql_and_shell_true():
    sample = CodeFile(
        path="routes/orders.py",
        content=(
            "import subprocess\n"
            "def run_job(cursor, order_id):\n"
            "    cursor.execute(f'SELECT * FROM orders WHERE id = {order_id}')\n"
            "    subprocess.run(f'echo {order_id}', shell=True)\n"
        ),
    )
    findings = analyze_python_files([sample])
    rule_ids = {f.ruleId for f in findings}
    assert "CS-SQLI-001" in rule_ids
    assert "CS-CMDI-003" in rule_ids


def test_ignores_parameterized_sql_and_safe_subprocess():
    safe = CodeFile(
        path="routes/safe.py",
        content=(
            "import subprocess\n"
            "def run_safe(cursor, order_id):\n"
            "    cursor.execute('SELECT * FROM orders WHERE id = %s', (order_id,))\n"
            "    subprocess.run(['echo', order_id], shell=False, check=True)\n"
        ),
    )
    findings = analyze_python_files([safe])
    assert findings == []
