import os
import yaml

# Load .githubactionsignore
with open('.githubactionsignore', 'r') as f:
    ignore_dirs = f.read().splitlines()

# Get all directories in the root
all_dirs = [d for d in os.listdir('.') if os.path.isdir(d) and d not in ignore_dirs]

# Load workflow file
with open('.github/workflows/main.yml', 'r') as f:
    workflow = yaml.safe_load(f)

# Get directories in the matrix
matrix_dirs = workflow['jobs']['test']['strategy']['matrix']['directory']

# Receipt examples use their own multi-runtime test job. Only count a directory
# when its build runs on master and the shared HTML assertions run in the same job.
with open('.github/workflows/receipt-previews.yml', 'r') as f:
    receipts = yaml.load(f, Loader=yaml.BaseLoader)
push = receipts['on']['push']
steps = receipts['jobs']['check']['steps']
if 'master' in push['branches'] and any(
    step.get('run') == 'node email-preview-recipes/check-receipt.mjs' and 'if' not in step
    for step in steps
):
    for step in steps:
        folder = step.get('working-directory')
        if folder and folder + '/**' in push['paths'] and 'run' in step and 'if' not in step:
            matrix_dirs.append(folder)

# Check if all directories are in the matrix
missing_dirs = [d for d in all_dirs if d not in matrix_dirs]

if missing_dirs:
    print("Missing directories in the matrix:", *sorted(missing_dirs), sep="\n")
    exit(1)
