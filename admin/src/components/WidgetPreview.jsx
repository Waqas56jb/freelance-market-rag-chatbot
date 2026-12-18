import AssistantPortrait from "./AssistantPortrait";

/* Small copy of what a visitor sees when the chat opens (it opens straight in the chat, no cover page):
   the header, the greeting and the popular questions as buttons. Updates as the settings change. */
export default function WidgetPreview({ settings }) {
  const colors = { "--pv-head": settings.headerColor, "--pv-main": settings.buttonColor };

  return (
    <div className="preview" style={colors}>
      <div className="preview__head">
        <AssistantPortrait />
        <strong>{settings.assistantName}</strong>
      </div>
      <div className="preview__log">
        <div className="preview__msg">{settings.greeting}</div>
        {settings.popularQuestions.map((q, i) => (
          <div className="preview__chip" key={i}>{q}</div>
        ))}
      </div>
      <div className="preview__input">Write your question</div>
    </div>
  );
}
