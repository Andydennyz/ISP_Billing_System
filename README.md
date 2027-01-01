<div align="center">

# 🌐 ISP BILLING SYSTEM

### INTELLIGENCE. CONNECTIVITY. NETWORK CONTROL.

**A modern Internet Service Provider billing and network management platform.**

Manage · Authenticate · Monitor · Automate

<br/>

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-Powered-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)
![Convex](https://img.shields.io/badge/Convex-Backend-EE342F?logo=convex&logoColor=white)
![FreeRADIUS](https://img.shields.io/badge/FreeRADIUS-Authentication-009688)
![MikroTik](https://img.shields.io/badge/MikroTik-RouterOS-293239)
![Docker](https://img.shields.io/badge/Docker-Containerized-2496ED?logo=docker&logoColor=white)

<br/>

**One Platform. Complete ISP Operations.**

</div>

---

## ✨ About

The ISP Billing System is a centralized Internet Service Provider management platform designed to bring subscriber administration, billing, network infrastructure, and authentication into one unified environment.

Combining a modern web application with a distributed network architecture, the platform connects administrative operations with the infrastructure responsible for delivering internet services.

From subscriber registration and subscription management to RADIUS authentication, router administration, and financial operations, the system provides a centralized operational environment for managing an ISP.

---

## 🚀 Features

<table>
<tr>
<td width="50%" valign="top">

### 👥 Subscriber Management

- Subscriber registration and administration
- PPPoE, Hotspot and Static IP accounts
- Subscription and package assignment
- Account status management
- Subscriber connectivity information

</td>
<td width="50%" valign="top">

### 💳 Billing & Payments

- Invoice generation and management
- Payment tracking
- M-Pesa integration
- Transaction management
- Financial reporting
- Outstanding balance monitoring

</td>
</tr>

<tr>
<td width="50%" valign="top">

### 🌐 Network Infrastructure

- MikroTik RouterOS integration
- Router registration and management
- WireGuard tunnel infrastructure
- Network server management
- Router health monitoring
- Connected peer synchronization

</td>
<td width="50%" valign="top">

### 🔐 RADIUS Authentication

- FreeRADIUS integration
- Subscriber authentication
- Authorization and access control
- RADIUS accounting
- Active session tracking
- Authentication logs

</td>
</tr>

<tr>
<td width="50%" valign="top">

### 📊 Dashboard & Analytics

- Subscriber statistics
- Financial summaries
- Network device monitoring
- Router connection status
- Authentication activity
- Operational insights

</td>
<td width="50%" valign="top">

### 🎫 Operations & Support

- Support ticket management
- User roles and permissions
- Audit logging
- System notifications
- Operational administration
- Activity tracking

</td>
</tr>
</table>

---

## 🛠️ Technology Stack

The platform combines modern frontend engineering, cloud backend infrastructure, network authentication, and router management.

### Frontend

| Technology | Role |
|:---|:---|
| React 19 | User interface |
| TypeScript | Application logic |
| Vite 7 | Development and build tooling |
| Tailwind CSS 4 | Styling |
| React Router 7 | Application routing |
| Motion | Interface animations |
| Recharts | Data visualization |
| Radix UI | Accessible interface components |
| Lucide React | Icon system |

### Backend & Data

| Technology | Role |
|:---|:---|
| Convex | Backend platform |
| Convex Functions | Queries, mutations and actions |
| Convex Database | Application data storage |
| TypeScript | Backend logic and validation |
| Hercules OIDC | Authentication provider |

### Network Infrastructure

| Technology | Role |
|:---|:---|
| MikroTik RouterOS | Subscriber network management |
| FreeRADIUS | Authentication and authorization |
| WireGuard | Secure network tunnels |
| Ubuntu Server | Network authentication server |
| RADIUS REST Module | Communication between FreeRADIUS and the application |

### Payments & Infrastructure

| Technology | Role |
|:---|:---|
| Safaricom Daraja API | M-Pesa payment integration |
| Docker | Application containerization |
| Nginx | Web serving and reverse proxy |
| Git & GitHub | Version control |

---

## 🏗️ System Architecture

The platform follows a distributed architecture consisting of a web application, cloud backend, persistent data layer, and external network infrastructure.

### 1. Application Architecture

```mermaid
flowchart TB

    USER(["👤 ISP ADMIN / STAFF"])

    subgraph CLIENT["🖥️ PRESENTATION LAYER"]
        WEB["🌐 ISP Web Dashboard"]
        REACT["React 19 + TypeScript"]
        UI["UI Components"]
        CHARTS["Charts & Analytics"]

        WEB --> REACT
        REACT --> UI
        REACT --> CHARTS
    end

    subgraph BACKEND["⚡ APPLICATION LAYER"]
        CONVEX["Convex Backend"]

        AUTH["🔐 Authentication & Authorization"]
        SUB["👥 Subscriber Management"]
        BILL["💳 Billing & Payments"]
        NET["🌐 Network Management"]
        RAD["📡 RADIUS Services"]
        API["HTTP API & Integrations"]

        CONVEX --> AUTH
        CONVEX --> SUB
        CONVEX --> BILL
        CONVEX --> NET
        CONVEX --> RAD
        CONVEX --> API
    end

    subgraph DATA["🗄️ DATA LAYER"]
        DB[("Convex Database")]

        USERS["Users & Roles"]
        CUSTOMERS["Subscribers & Packages"]
        FINANCE["Invoices & Transactions"]
        NETWORK["Routers & Servers"]
        SESSIONS["RADIUS Logs & Sessions"]

        DB --- USERS
        DB --- CUSTOMERS
        DB --- FINANCE
        DB --- NETWORK
        DB --- SESSIONS
    end

    subgraph EXTERNAL["🌍 EXTERNAL SERVICES"]
        OIDC["Hercules OIDC"]
        MPESA["Safaricom Daraja API"]
        INFRA["Network Infrastructure"]
    end

    USER --> WEB
    REACT <-->|HTTPS / Reactive Queries| CONVEX
    AUTH <--> OIDC
    BILL <-->|Payment Requests & Callbacks| MPESA
    API <--> INFRA
    CONVEX <--> DB
```

### 2. Network & Authentication Architecture

This is the infrastructure connecting the ISP management platform to subscriber authentication and network devices.

```mermaid
flowchart TB

    subgraph SUBSCRIBERS["👥 SUBSCRIBER NETWORK"]
        CPE["Subscriber Routers / CPE"]
        DEVICES["Subscriber Devices"]
    end

    subgraph MIKROTIK["🌐 MIKROTIK INFRASTRUCTURE"]
        ROUTER["MikroTik RouterOS / CHR"]
        PPP["PPPoE / Hotspot"]
        NAS["RADIUS Client"]
        WGCLIENT["WireGuard Peer"]
        
        ROUTER --> PPP
        ROUTER --> NAS
        ROUTER --> WGCLIENT
    end

    subgraph TUNNEL["🔐 SECURE NETWORK TRANSPORT"]
        WG["WireGuard Tunnel"]
    end

    subgraph UBUNTU["🐧 UBUNTU NETWORK SERVER"]
        AGENT["Network Server Agent"]
        WGSERVER["WireGuard Server"]
        FR["FreeRADIUS"]
        REST["RADIUS REST Module"]

        WGSERVER <--> AGENT
        FR --> REST
    end

    subgraph CLOUD["☁️ CONVEX CLOUD BACKEND"]
        HTTP["HTTP API Endpoints"]
        AUTH["Subscriber Authentication"]
        ACCOUNT["Authorization & Accounting"]
        DB[("Subscriber & Session Database")]
        HEALTH["Router & Server Monitoring"]

        HTTP --> AUTH
        HTTP --> ACCOUNT
        AUTH <--> DB
        ACCOUNT <--> DB
        HEALTH <--> DB
    end

    subgraph DASHBOARD["🖥️ ISP MANAGEMENT"]
        WEB["ISP Dashboard"]
    end

    DEVICES --> CPE
    CPE --> ROUTER
    NAS -->|RADIUS Requests| WG
    WGCLIENT <--> WG
    WG <--> WGSERVER
    WGSERVER --> FR

    REST <-->|HTTPS REST API| HTTP

    AGENT <-->|Heartbeat & Peer Sync| HTTP

    ROUTER -->|Router Registration| HTTP

    WEB <-->|Queries & Mutations| CLOUD
```

### Architecture Overview

| Component | Responsibility |
|:---|:---|
| Web Application | ISP administration and monitoring |
| Convex | Application backend and data services |
| Convex Database | Persistent subscriber and operational records |
| MikroTik | Subscriber connectivity and RADIUS requests |
| WireGuard | Secure communication between network infrastructure components |
| Ubuntu Server | Hosts the network authentication infrastructure |
| FreeRADIUS | Processes subscriber authentication and accounting |
| HTTP API | Connects network services with the cloud backend |

---

## 🔄 How the System Works

### Subscriber Authentication Flow

```mermaid
flowchart LR

    A(["👤 Subscriber"])
    B["🌐 MikroTik Router"]
    C["🔐 WireGuard Tunnel"]
    D["🐧 FreeRADIUS"]
    E["⚡ Convex RADIUS API"]
    F[("🗄️ Subscriber Database")]
    G(["✅ Access Granted"])
    X(["❌ Access Rejected"])

    A --> B
    B --> C
    C --> D
    D --> E
    E <--> F

    F -->|Valid & Active| G
    F -->|Invalid / Suspended| X
```

### Subscriber Billing Workflow

```mermaid
flowchart LR

    A(["👤 Subscriber"])
    B["📦 Select Package"]
    C["🧾 Generate Invoice"]
    D["💳 Initiate Payment"]
    E["📱 M-Pesa"]
    F["🔔 Payment Callback"]
    G["🗄️ Update Transaction"]
    H(["✅ Payment Confirmed"])

    A --> B --> C --> D --> E
    E --> F --> G --> H
```

### Network Server Communication

```mermaid
flowchart LR

    A["☁️ Convex Backend"]
    B["📡 Network Server API"]
    C["🐧 Ubuntu Server Agent"]
    D["🔐 WireGuard"]
    E["🌐 MikroTik Routers"]

    A <-->|HTTPS| B
    B <-->|Heartbeat / Peer Sync| C
    C <--> D
    D <--> E
```

---

## 📂 Project Structure

```text
ISP_Billing_System/
│
├── convex/                     # Backend application
│   ├── _generated/             # Generated Convex bindings
│   ├── schema.ts               # Database schema
│   ├── authorization.ts        # Role-based access control
│   ├── subscribers.ts          # Subscriber operations
│   ├── packages.ts             # Internet packages
│   ├── financials.ts            # Financial operations
│   ├── payments.ts             # Payment processing
│   ├── radius.ts               # RADIUS operations
│   ├── routers.ts              # MikroTik router management
│   ├── servers.ts              # Network server management
│   ├── network.ts              # Network devices
│   ├── router_health.ts        # Router health monitoring
│   ├── router_routes.ts        # Router HTTP endpoints
│   ├── server_routes.ts        # Server HTTP endpoints
│   └── http.ts                 # HTTP API routing
│
├── src/                        # Frontend application
│   ├── assets/                 # Static assets
│   ├── components/             # Reusable UI components
│   ├── hooks/                  # Custom React hooks
│   ├── lib/                    # Utilities and integrations
│   ├── pages/                  # Application pages
│   ├── App.tsx                 # Application root
│   ├── main.tsx                # Application entry
│   └── index.css               # Global styles
│
├── public/                     # Public assets
├── Dockerfile                  # Container build
├── compose.yaml                # Docker Compose configuration
├── nginx.conf                  # Nginx configuration
├── package.json                # Dependencies and scripts
├── vite.config.ts              # Vite configuration
└── README.md
```

---

## ⚡ Getting Started

### Prerequisites

- Node.js
- pnpm
- Convex deployment
- Configured OIDC authentication provider

### Installation

```bash
# Clone the repository
git clone https://github.com/Andydennyz/ISP_Billing_System.git

# Enter project directory
cd ISP_Billing_System

# Install dependencies
pnpm install

# Start development server
pnpm dev
```

### Build

```bash
pnpm build
```

### Lint

```bash
pnpm lint
```

### Backend Development

```bash
npx convex dev
```

Configure the required environment variables before starting the application.

---

## 🎯 Engineering Philosophy

<table>
<tr>
<td width="33%" align="center">

### 🔗 Integration

Unified communication between billing, authentication, and network infrastructure.

</td>
<td width="33%" align="center">

### ⚙️ Automation

Reduce repetitive ISP operations through centralized services and automated workflows.

</td>
<td width="33%" align="center">

### 📈 Scalability

A modular architecture designed to evolve alongside growing network infrastructure.

</td>
</tr>
</table>

---

## 🗺️ Development Roadmap

- [x] Core ISP management platform
- [x] Subscriber and package management
- [x] Billing and financial operations
- [x] Convex backend integration
- [x] Router and network server management
- [x] WireGuard peer management
- [x] RADIUS API integration
- [x] M-Pesa payment integration
- [ ] Complete network infrastructure deployment
- [ ] Production authentication testing
- [ ] Advanced network analytics
- [ ] Enhanced subscriber self-service portal
- [ ] Futuristic 3D dashboard redesign

---

<div align="center">

# 🌐 ISP BILLING SYSTEM

### CONNECTIVITY. AUTOMATION. INTELLIGENCE.

**Built to power modern Internet Service Providers.**

*One network. One platform. Complete control.*

</div>