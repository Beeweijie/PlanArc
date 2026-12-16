# Development and operations

See the [project README](../README.md) for installation and one-command startup. Run these PowerShell commands from the project root. The previously verified environment used Python 3.12.16, Node.js 22.18.0 and npm 10.9.3. Dependencies are recorded in [requirements.txt](../requirements.txt) and [package-lock.json](../frontend/package-lock.json).

## Run the services separately

Use two PowerShell windows for live reload. Press Ctrl+C in each window to stop its service.

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

```powershell
npm.cmd --prefix frontend run dev
```

The [startup script](../start.ps1) skips ports with existing listeners and writes new services' output and errors to `.local/api.*.log` and `.local/web.*.log`. If the page loads without client data, check that the [local API documentation](http://127.0.0.1:8000/docs) says **PlanArc adviser workspace**, then check the process on port 8000 and the API logs. Restart the script-launched API to load Python changes.

## Data and APIs

Data defaults to `.local`. Set `FOLIO_DATA` before starting the backend to isolate the SQLite database and recordings. First use initialises tables and adds missing demo clients. Reproduce issues with older data on an independent copy, keeping the database and sibling `audio/` directory together. See [database configuration](../backend/core/database.py) and [initialisation](../backend/bootstrap.py).

Use the running service's [OpenAPI JSON](http://127.0.0.1:8000/openapi.json) for request bodies, response models and validation fields.

| Task | Endpoint | Behaviour |
| --- | --- | --- |
| Find clients | `GET /api/directory` | Filter, search and page through the directory. Read an individual client with `GET /api/clients/{cid}`. |
| Create and organise cases | `POST /api/clients/{cid}/cases`, `PUT /api/clients/{cid}/cases/{case_id}` | Supply the client revision. `details` holds the title, objective and status. `file_ids` and `meeting_ids` identify items to link. Set `remove` to true to unlink. |
| Create or copy a file | `POST /api/clients/{cid}/files` | Create a file with independent inputs for the same client. |
| Preview or check retirement | `POST /api/clients/{cid}/preview`, `GET /api/clients/{cid}/files/{fid}/retirement` | Preview calculates the supplied draft. The retirement endpoint calculates a saved file. |
| Save or select | `PUT /api/clients/{cid}/files/{fid}`, `POST /api/clients/{cid}/selection` | Save checks file version. Selection captures the chosen Plan and results. HTTP 409 means the versions need reconciliation. |

## Verify changes

Check primary workflows in a desktop browser using both mouse and keyboard navigation.

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests
node.exe --test frontend/tests/*.test.js
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run build
```

Run the retirement regression suite separately when needed.

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -p test_retirement_review.py -v
```

For visible changes to navigation or editing, use [Jamie's acceptance case](acceptance.md) in the browser. Check previews, swapping sides, cancelling and saving each side independently. Use an isolated demo database to keep real client records separate.

## Keep documentation in sync

- Update [product requirements](product.md) when menus, terminology or interaction sequences change. Record proposals in [design decisions](decisions.md).
- When inputs, formulas, price bases or effective dates change, update the [financial specification](financial-spec.md) and add inputs, expected results and reproduction steps to the [acceptance record](acceptance.md).
- Check the [architecture](architecture.md) and OpenAPI when API or storage boundaries change. Keep the README commands executable when startup changes.
