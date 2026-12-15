import React, { useEffect, useState } from "react"
import { Alert, Button, Card, Form, Input, Popconfirm, Space, Spin } from "antd"
import { httpsCallable } from "firebase/functions"
import moment from "moment"
import { functions } from "../../../lib/firebase"
import CustomMessage from "../../custom-message"

interface RsvpLinkData {
  url: string | null
  updatedAt: string | null
  updatedBy: string | null
}

const SHORT_LINK = "sandiegojamaat.net/rsvp"
const SHORT_LINK_SHAPE = `${SHORT_LINK}?p=rsvp&e=<event id>`
const EXAMPLE_SHORT = `${SHORT_LINK}?p=rsvp&e=2026-12-14-some-miqaat`
const EXAMPLE_TARGET =
  "https://script.google.com/macros/s/<deployment-id>/exec?p=rsvp&e=2026-12-14-some-miqaat"
// Long links must wrap on phones.
const codeStyle = { wordBreak: "break-all" as const }

const getRsvpLink = httpsCallable<void, RsvpLinkData>(functions, "getRsvpLink")
const setRsvpLink = httpsCallable<{ url: string | null }, RsvpLinkData>(
  functions,
  "setRsvpLink",
)

const RsvpLink = () => {
  const [form] = Form.useForm()
  const [current, setCurrent] = useState<RsvpLinkData | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    const load = async () => {
      try {
        const result = await getRsvpLink()
        setCurrent(result.data)
        form.setFieldsValue({ url: result.data.url || "" })
      } catch (error: any) {
        CustomMessage("error", error.message || "Could not load the RSVP link")
      } finally {
        setIsLoading(false)
      }
    }
    load()
  }, [form])

  const save = async (url: string | null) => {
    setIsSaving(true)
    try {
      const result = await setRsvpLink({ url })
      setCurrent(result.data)
      form.setFieldsValue({ url: result.data.url || "" })
      CustomMessage(
        "success",
        result.data.url ? "RSVP link updated" : "RSVP link cleared",
      )
    } catch (error: any) {
      CustomMessage("error", error.message || "Could not save the RSVP link")
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Card title="RSVP Link">
      <Spin spinning={isLoading || isSaving}>
        <p>
          Choose where{" "}
          <a href={`https://${SHORT_LINK}`} target="_blank" rel="noreferrer">
            {SHORT_LINK}
          </a>{" "}
          sends people. A change takes effect immediately.
        </p>
        <p>
          Short link for a miqaat: <code style={codeStyle}>{SHORT_LINK_SHAPE}</code>
          <br />
          The parameters <code>p</code>, <code>e</code> and <code>q</code> are
          passed on to the Base URL. Other parameters are dropped.
        </p>

        {current && (
          <Alert
            style={{ marginBottom: "1.5rem" }}
            type={current.url ? "info" : "warning"}
            message={
              current.url ? (
                <>
                  Currently redirects to{" "}
                  <a href={current.url} target="_blank" rel="noreferrer">
                    {current.url}
                  </a>
                </>
              ) : (
                "No RSVP link is set. Visitors see a 'no RSVP open right now' message."
              )
            }
            description={
              current.updatedAt
                ? `Last changed ${moment(current.updatedAt).format(
                    "MMM D, YYYY h:mm a",
                  )}${current.updatedBy ? ` by ${current.updatedBy}` : ""}`
                : undefined
            }
          />
        )}

        <Form
          form={form}
          layout="vertical"
          onFinish={values => save(values.url.trim())}
        >
          <Form.Item
            name="url"
            label="Base URL"
            extra={
              <>
                Set this once, to the RSVP app&apos;s <code>/exec</code>{" "}
                address. Each short link carries its own miqaat, so you do not
                change this for every miqaat. For example,{" "}
                <code style={codeStyle}>{EXAMPLE_SHORT}</code> goes to{" "}
                <code style={codeStyle}>{EXAMPLE_TARGET}</code>.
              </>
            }
            rules={[
              { required: true, message: "Please enter a URL" },
              {
                type: "url",
                message: "Enter a full URL that starts with https://",
              },
            ]}
          >
            <Input placeholder="https://script.google.com/macros/s/.../exec" />
          </Form.Item>
          <Space>
            <Button type="primary" htmlType="submit" disabled={isLoading}>
              Save
            </Button>
            {current?.url && (
              <Popconfirm
                title="Clear the RSVP link?"
                description="Visitors will see a 'no RSVP open' message."
                okText="Clear"
                onConfirm={() => save(null)}
              >
                <Button danger>Clear link</Button>
              </Popconfirm>
            )}
          </Space>
        </Form>
      </Spin>
    </Card>
  )
}

export default RsvpLink
