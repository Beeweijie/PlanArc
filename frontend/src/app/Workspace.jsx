import React from "react";
import { Icon } from "../shared/ui";
import { initials } from "../shared/format";

export function Workspace({ client, clientCount, go }) {
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Workspace</h1>
          <p>Return to your client files and meeting notes.</p>
        </div>
      </div>
      <div className="overview-grid">
        <section className="panel reading">
          <h2>Client directory</h2>
          <p>
            {clientCount ?? "…"} individual client{" "}
            {clientCount === 1 ? "file" : "files"} in {import.meta.env.VITE_DEMO_RELEASE ? "the shared demo" : "your local workspace"}.
          </p>
          <button className="btn primary" onClick={() => go("clients")}>
            View clients
          </button>
        </section>
        {client && (
          <section className="panel reading">
            <h2>Resume client</h2>
            <div className="profile-info">
              <span className="avatar client-avatar">{initials(client.name)}</span>
              <div>
                <h3>{client.name}</h3>
                <p>Individual client</p>
              </div>
            </div>
            <button className="btn" onClick={() => go("overview", client.id)}>
              Open client overview <Icon name="arrow" size={16} />
            </button>
          </section>
        )}
      </div>
    </>
  );
}
