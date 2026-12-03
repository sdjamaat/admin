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

const SHORT_LINKS = ["sandiegojamaat.net/rsvp", "rsvp.sandiegojamaat.net"]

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
          {SHORT_LINKS.map((link, index) => (
            <span key={link}>
              {index > 0 && " and "}
              <a href={`https://${link}`} target="_blank" rel="noreferrer">
                {link}
              </a>
            </span>
          ))}{" "}
          send people. A change takes effect immediately.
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
            label="Destination URL"
            rules={[
              { required: true, message: "Please enter a URL" },
              {
                type: "url",
                message: "Enter a full URL that starts with https://",
              },
            ]}
          >
            <Input placeholder="https://forms.gle/..." />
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
