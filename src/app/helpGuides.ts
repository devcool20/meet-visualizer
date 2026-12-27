import {
  Archive,
  BookOpen,
  Cloud,
  FileText,
  LifeBuoy,
  MessageCircle,
  Monitor,
  Pencil,
  Settings,
  Shield,
  Users,
  Video,
} from "lucide-react";

export const guides = [
  {
    id: "getting-started",
    icon: Video,
    name: "Getting started",
    title: "Your first meeting",
    intro:
      "Orumi is a video meeting room where you can ask questions, pull up a chart from a report and sketch an idea together.",
    steps: [
      [
        "Start a room",
        "Open the meeting room, sign in to host and choose New meeting. If someone invited you, open their link or paste the code and enter your display name.",
      ],
      [
        "Check your setup",
        "Allow camera and microphone access when prompted. Check your preview, pick your devices and join. You can switch either device off before entering.",
      ],
      [
        "Ask your first question",
        "Open More meeting controls and choose Type a prompt. Try “Draw a hexagon”. For a question about your files, choose a vault first.",
      ],
    ],
    link: "/meet",
    action: "Open meeting room",
  },
  {
    id: "people",
    icon: Users,
    name: "People & invites",
    title: "Invite your contacts",
    intro:
      "Share a room with your contacts through the messaging or email app you already use. You don’t need to upload an address book.",
    steps: [
      [
        "Send an invitation",
        "In the room, select Invite. Copy the invite link or meeting code and send it to your guests. Use the share sheet where available.",
      ],
      [
        "Let people in",
        "If host approval is on, guests wait for the host to admit them. In More meeting controls, open People. As host, choose Make co-host or Remove co-host role beside a participant. Co-hosts can present cards from their own vaults. Only the host can end the meeting.",
      ],
      [
        "Talk without interrupting",
        "Open Chat to send a message to the room, or pick a reaction in More meeting controls. Chat can appear in the host’s saved meeting.",
      ],
      [
        "Keep the call clear",
        "Orumi connects participants directly when possible. For a small call of up to six, turn off unused cameras if your connection slows down.",
      ],
    ],
    link: "/meet",
    action: "Open meeting room",
  },
  {
    id: "vaults",
    icon: Archive,
    name: "Vaults & files",
    title: "Bring a report to a call",
    intro:
      "A vault groups files Orumi can search together. Keep one per project or client so a question about sales goes to the right reports.",
    steps: [
      [
        "Create a vault",
        "Open Vaults, choose New vault and name it. Select Upload documents. Use PDF, DOCX, CSV or XLSX files up to 12 MB each.",
      ],
      [
        "Wait for Ready",
        "Orumi uploads a copy and indexes the contents for search. Parsing means work is still in progress. For scans, check that the text and table labels are legible.",
      ],
      [
        "Preview an answer",
        "Under Ask this vault, choose a Source or keep All ready documents. Enter a question, choose Auto or a chart format and select Preview answer. Add uncommon names under My vocabulary.",
      ],
      [
        "Use it in a meeting",
        "As host or co-host, open Vault and select the vault. Check that the button says Ask vault before asking about private documents. Switch vaults when you change projects.",
      ],
      [
        "Update a file",
        "Use the document’s menu to reindex its current copy. If you changed the original on your computer, upload the revised file and remove the obsolete copy.",
      ],
    ],
    link: "/dashboard",
    action: "Open vaults",
  },
  {
    id: "integrations",
    icon: Cloud,
    name: "Drive & Notion",
    title: "Connect Google Drive",
    intro:
      "Imports create a snapshot in a vault. Editing the original later won’t automatically update that snapshot.",
    steps: [
      [
        "Choose a destination",
        "Create a vault first. Open Integrations, select Destination vault and choose Connect Google Drive. Pick the Google account that owns or can read the file.",
      ],
      [
        "Choose files",
        "Approve the request and choose files from Google Drive. You can select Docs, Sheets, Slides, PDF, DOCX, CSV and XLSX. Review the checked items and choose Apply selection.",
      ],
      [
        "Check the import",
        "Open Vaults and wait for Ready. To remove an imported copy, uncheck it and apply the selection or remove it in Vaults. This leaves the original in Drive.",
      ],
      [
        "Import from Notion",
        "If Connect Notion is available, authorize the pages you want to share. Select nested pages separately. Imports include text and tables and exclude images. If setup is pending, export a supported file and upload it directly.",
      ],
      [
        "Disconnect",
        "End session closes the import session. To revoke Google access, use your Google Account’s third-party connections. Remove any remaining copies separately in Vaults.",
      ],
    ],
    link: "/dashboard/integrations",
    action: "Open integrations",
  },
  {
    id: "cards",
    icon: MessageCircle,
    name: "Questions & cards",
    title: "Ask for a useful answer",
    intro:
      "Hosts and co-hosts share Ask and Ask vault answers with everyone. Other participants can use Ask for private internet answers.",
    steps: [
      [
        "Speak or type",
        "Hold Shift while you speak and release to submit. Use Ctrl + Shift to review your words first. You can also open More meeting controls and select Type a prompt.",
      ],
      [
        "Request a visual",
        "Name the document, measure and period. Try “Graph monthly revenue from the Q3 report”. For a process, ask for a flow. Check figures against the source before sharing.",
      ],
      [
        "Follow up",
        "Ask “Which month grew fastest?” while the report is still in context. When switching documents, say the new file name. Use Report an issue on a card to flag an incorrect answer.",
      ],
      [
        "Arrange the cards",
        "Drag a card or focus it and use the arrow keys. Use its size controls or pinch with hand tracking when available. Open Cards in this meeting to bring a previous card back.",
      ],
    ],
    link: "/meet",
    action: "Open meeting room",
  },
  {
    id: "context",
    icon: BookOpen,
    name: "Context & captions",
    title: "Follow the conversation",
    intro:
      "Recent questions and cards help Orumi understand follow-ups. Live Context also picks up topics from speech when enabled.",
    steps: [
      [
        "Switch on Context",
        "With everyone’s consent, open More meeting controls and choose Turn context on. On supported browsers the Context pill says Listening until there’s a signal.",
      ],
      [
        "Explore a signal",
        "Open Context to see topics, metrics, open questions and decisions as they appear. Choose a metric to ask about it in the vault. Check Last call for follow-ups when available.",
      ],
      [
        "Use captions separately",
        "Choose Turn captions on for live text. Captions can be shared and saved with the meeting. Turning captions off doesn’t turn off Context. Use Turn context off to stop tracking speech.",
      ],
    ],
    link: "/meet",
    action: "Open meeting room",
  },
  {
    id: "screen",
    icon: Monitor,
    name: "Screen sharing",
    title: "Ask about a shared screen",
    intro:
      "Point out a detail in a shared window and get an explanation without switching tabs.",
    steps: [
      [
        "Share a window",
        "Choose Share screen from More meeting controls. Pick a tab, window or screen and confirm. Close private content first. Drag the camera tile away from important details.",
      ],
      [
        "Select the detail",
        "In the meeting on desktop, hold Alt + Q and trace around the item on the shared screen. Include labels, units and enough surrounding text to explain the selection.",
      ],
      [
        "Release to ask",
        "Releasing sends an image of that area for analysis. Check the answer card against the screen. If text is too small, zoom in and select again. Choose Stop sharing when done.",
      ],
    ],
    link: "/meet",
    action: "Open meeting room",
  },
  {
    id: "drawing",
    icon: Pencil,
    name: "Drawing & 3D",
    title: "Sketch an idea together",
    intro:
      "Use a sketch when it’s easier to show a shape than describe it. A shared drawing is visible to other people in the meeting.",
    steps: [
      [
        "Start a sketch",
        "Open the pencil control and draw with your mouse or finger. Leave space around the outline so it’s easy to read.",
      ],
      [
        "Ask for a shape",
        "For a clean geometric example, type “Draw a hexagon” or “Show a cube in 3D” as a general prompt.",
      ],
      [
        "Change the view",
        "Drag a 3D model to turn it and show a different face. Use the card controls to move or resize the example.",
      ],
    ],
    link: "/meet",
    action: "Open meeting room",
  },
  {
    id: "saved",
    icon: FileText,
    name: "Saved meetings",
    title: "Keep a meeting record",
    intro:
      "A saved meeting is a timeline of cards, chat and available captions. It can include the host’s private answers. Review it before sending anyone a copy.",
    steps: [
      [
        "End as host",
        "Choose End meeting and confirm. This closes the room for everyone and prepares a temporary draft on the server. Leaving as a guest doesn’t create a host archive.",
      ],
      [
        "Save before leaving",
        "Select Save meeting on the ended screen, then Open saved meeting. The draft can expire within 30 minutes. Save it right away, before closing or refreshing the page.",
      ],
      [
        "Find a moment",
        "Open Dashboard → Saved. Look for the meeting date and first vault name. Open the timeline to see who asked, when the question came in and what appeared.",
      ],
      [
        "Manage the record",
        "Edit Meeting name and choose Rename. Download HTML keeps a separate file on your device. Delete removes the saved entry. Any downloaded copies remain where you saved them.",
      ],
    ],
    link: "/dashboard/saved",
    action: "Open saved meetings",
  },
  {
    id: "privacy",
    icon: Shield,
    name: "Data & privacy",
    title: "Where does my data live?",
    intro:
      "Orumi uses both browser storage and online services. Clearing your browser won’t delete files saved to your account.",
    steps: [
      [
        "In this browser",
        "Your display name, appearance, vocabulary and some meeting preferences can stay on this device. A temporary vault list may be cached in the tab. Guest vault access is tied to the browser. Clearing site data can remove that access.",
      ],
      [
        "In your account",
        "Uploaded copies, imported documents and searchable indexes are stored online. Delete documents or vaults in Vaults. Saved meetings are separate records. Manage those in Saved.",
      ],
      [
        "When you ask",
        "Questions, relevant document content, meeting context or selected screen images may be sent to AI services to generate a response. Only use information you have permission to process.",
      ],
      [
        "In the room",
        "Everyone sees the cards presented by hosts and co-hosts. Sharing your screen can also reveal private answers. Check the window before sharing.",
      ],
    ],
    link: "/privacy",
    action: "Read the privacy policy",
  },
  {
    id: "sensitivity",
    icon: Settings,
    name: "Settings",
    title: "Make Orumi fit your calls",
    intro:
      "Use Dashboard → Settings for card preferences. Use the controls in your room for the current call.",
    steps: [
      [
        "Choose what triggers a card",
        "Check How cards are triggered. Hold to talk gives you control over when to ask. Matching runs from Strict for closer matches to Loose for broader ones.",
      ],
      [
        "Choose where cards appear",
        "Set Card position to the side that leaves your presentation clear, or use Auto. Enable Reduce card motion for quieter transitions.",
      ],
      [
        "Review your preferences",
        "Check Save transcript snippets before the meeting. In the room, use the microphone and camera controls for your devices. Use the theme button to choose light, dark or system appearance.",
      ],
    ],
    link: "/dashboard/settings",
    action: "Open settings",
  },
  {
    id: "troubleshooting",
    icon: LifeBuoy,
    name: "Troubleshooting",
    title: "Get back into the room",
    intro:
      "Start with the symptom you see. You can still type a question if voice input is unavailable.",
    steps: [
      [
        "The invite won’t open",
        "Paste the full link or code into Join with a code or link. Check with the host that the room is open and your request has been approved.",
      ],
      [
        "No camera or microphone",
        "Check the site permissions in Chrome or Edge, close other apps using the device and select the correct input in the preview. Check the hardware mute switch too.",
      ],
      [
        "Drive won’t connect",
        "Choose a destination vault first. Allow the Google sign-in window and confirm you’re using the account with access. If the provider is pending, upload a local copy.",
      ],
      [
        "An answer seems wrong",
        "Check the vault and Ready status. Preview the question with one Source, include the page or column name and compare the result to the file. Report an issue on the card if it’s still wrong.",
      ],
      [
        "Save meeting is missing",
        "Only the host can save the prepared draft. If ending returns an error, retry before choosing End without saving. Look in Saved for records already saved.",
      ],
    ],
    link: "/dashboard",
    action: "Open dashboard",
  },
];
