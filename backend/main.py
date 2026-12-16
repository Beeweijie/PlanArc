"""PlanArc runs as one FastAPI application with business routers."""
from fastapi import FastAPI

from backend.bootstrap import lifespan
from backend.clients.routes import router as clients
from backend.clients.cases import router as cases
from backend.financial_files.routes import router as financial_files
from backend.meetings.ai_routes import router as meeting_ai
from backend.meetings.routes import router as meetings
from backend.planning.super_products import router as super_products
from backend.planning.routes import router as planning


app = FastAPI(title="PlanArc adviser workspace", lifespan=lifespan)
for router in (clients, cases, meetings, meeting_ai, financial_files, planning, super_products):
    app.include_router(router)
