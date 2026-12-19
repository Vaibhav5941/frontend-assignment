# All Work — Studio Work Tracker

A redesigned work management dashboard that helps production teams quickly identify overdue tasks, blocked work, upcoming deadlines, and client-wise progress.

## 1. The Three Questions

The dashboard is designed to answer these three questions within five seconds:

1. **What needs my attention right now?** — Identify overdue, blocked, urgent, and high-priority tasks.
2. **What is happening across all clients?** — Understand task statuses, completed work, and outstanding work by client.
3. **What should I work on next?** — Find upcoming deadlines and see who owns each task.

## 2. Design Decisions

### What I Removed
- Removed the separate ID column and displayed task IDs beneath task titles.
- Removed the separate Type column and grouped it with task information.
- Hid completed tasks from the default view to prioritize active work.
- Removed sidebar navigation items that had no functional destinations.

### What I Grouped
- Combined client and brand information into one section.
- Grouped tasks by deadline: Overdue, Due Today, Next 7 Days, Later, and Completed.
- Used status and priority badges to make important information easier to identify.
- Made summary cards interactive so users can filter tasks directly.

### What I Moved
- Moved the task queue below the attention and overview sections.
- Moved filters into a toolbar above the task list.
- Moved task details into a responsive drawer that displays additional information when a task is selected.

## 3. Key Features

- Dynamic dashboard statistics using JSON data.
- Search by task title, client, brand, owner, and type.
- Combined filters for client, status, priority, owner, and due date.
- Task sorting by deadline and priority.
- Client-wise work overview.
- Task details with owner information.
- Light and dark themes.
- Responsive desktop, tablet, and mobile layouts.
- Pagination for large datasets.

## 4. Data States

The application supports three preview modes:

| Mode | Description |
|---|---|
| Normal | Displays the original 50 tasks from the provided JSON data. |
| Empty | Displays an empty dataset state with an option to load sample data. |
| Overloaded | Generates 250 tasks (5x the original dataset) for testing larger workloads. |

Search results with no matching tasks are handled separately from an empty dataset.

## 5. Technologies Used

- HTML5
- CSS3
- Vanilla JavaScript (ES Modules)
- JSON
- Git and GitHub

The application uses a lightweight frontend architecture without requiring a build step or additional dependencies.

## 6. Run Locally

Clone the repository:

```bash
git clone https://github.com/Vaibhav5941/frontend-assignment.git
cd frontend-assignment
```

Start a local server:

```bash
python -m http.server 8000
```

Open:

http://localhost:8000

## 7. Deployment

The project can be deployed as a static website using Vercel, Netlify, or GitHub Pages.

For Vercel:
1. Import the GitHub repository.
2. Select the **Other** framework preset.
3. Leave the build command empty.
4. Keep the output directory as the repository root.
5. Deploy.

## 8. AI Tool Usage

Claude (Anthropic) was used as a development assistant to help analyze the assignment, explore the provided JSON data, develop the dashboard structure, and implement the frontend.

The implementation was reviewed against the assignment requirements, with the goal of maintaining a functional, responsive, and user-friendly experience.
