import React, { useState } from "react"
import { Card, Collapse, Modal, Form, Input, InputNumber } from "antd"
import { Row, Col, Button } from "react-bootstrap"
import styled from "styled-components"
import { httpsCallable } from "firebase/functions"
import { functions } from "../../../../lib/firebase"
import { onFinishFailed } from "../../../../functions/forms"
import CustomMessage from "../../../custom-message"
const { Panel } = Collapse
const { confirm } = Modal

const showUserDeleteModal = (user: any) => {
  confirm({
    title: `Delete the account for ${user.firstname} ${user.lastname}?`,
    content: user.familyhead
      ? "This person is a head of family. Deleting them also deletes their family record (address, members and FMB enrollment). This cannot be undone."
      : "Their login and profile are deleted. Their slot in the family stays, so they can be invited again. This cannot be undone.",
    okText: "Delete",
    okType: "danger",
    onOk: async () => {
      try {
        await httpsCallable(functions, "deleteUserAccount")({ uid: user.uid })
        CustomMessage("success", `Deleted ${user.firstname} ${user.lastname}`)
      } catch (error: any) {
        CustomMessage("error", error.message, 6)
      }
    },
  })
}

const EditUserModal = ({ open, user, setVisible }: any) => {
  const [form] = Form.useForm()
  const [saving, setSaving] = useState(false)

  const onFinish = async (values: any) => {
    setSaving(true)
    try {
      await httpsCallable(functions, "updateUserAccount")({ uid: user.uid, ...values })
      CustomMessage("success", "Account updated")
      setVisible(false)
    } catch (error: any) {
      CustomMessage("error", error.message, 6)
    }
    setSaving(false)
  }

  const onCancel = () => {
    form.resetFields()
    setVisible(false)
  }

  return (
    <Modal
      title={`Edit ${user.firstname} ${user.lastname}`}
      open={open}
      onOk={() => form.submit()}
      onCancel={onCancel}
      okText="Save"
      confirmLoading={saving}
      destroyOnClose
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={onFinish}
        onFinishFailed={() => onFinishFailed(form)}
        initialValues={user}
        preserve={false}
      >
        <Form.Item name="firstname" label="First name" rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
        <Form.Item name="lastname" label="Last name" rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
        <Form.Item
          name="email"
          label="Email (also changes their login)"
          rules={[{ required: true, type: "email", message: "Please enter a valid email" }]}
        >
          <Input />
        </Form.Item>
        <Form.Item name="its" label="ITS #" rules={[{ required: true }]}>
          <InputNumber style={{ width: "100%" }} controls={false} />
        </Form.Item>
        <Form.Item name="phone" label="Phone" rules={[{ required: true }]}>
          <InputNumber style={{ width: "100%" }} controls={false} />
        </Form.Item>
        <Form.Item
          name="yob"
          label="Year of birth"
          rules={[{ required: true, pattern: /^\d{4}$/, message: "Please enter a 4-digit year" }]}
        >
          <Input inputMode="numeric" maxLength={4} />
        </Form.Item>
      </Form>
    </Modal>
  )
}

const SingleAccountCard = ({ user }: any) => {
  const [editVisible, setEditVisible] = useState(false)

  return (
    <SingleAccountCardWrapper>
      <Card
        style={{ marginBottom: "1rem" }}
        bodyStyle={{
          paddingTop: "1rem",
          paddingBottom: "1rem",
        }}
      >
        <h5>
          {user.firstname} {user.lastname}
        </h5>
        <p>{user.email}</p>
        <Collapse style={{ padding: "-10px" }}>
          <Panel header="Details" key="1">
            <ul style={{ paddingLeft: "1.6rem", marginBottom: ".5rem" }}>
              <li>Head of Family: {user.familyhead ? "Yes" : "No"}</li>
              <li>ITS: {user.its}</li>
              <li>Phone: {user.phone}</li>
              <li>YOB: {user.yob}</li>
            </ul>
          </Panel>
        </Collapse>
        <Row style={{ marginTop: ".7rem" }}>
          <Col xs={6} className="btn-col">
            <Button
              variant="outline-danger"
              onClick={() => showUserDeleteModal(user)}
            >
              Delete
            </Button>
          </Col>
          <Col xs={6}>
            <Button
              variant="outline-warning"
              onClick={() => setEditVisible(true)}
            >
              Edit
            </Button>
          </Col>
        </Row>
      </Card>
      {editVisible && (
        <EditUserModal open={editVisible} setVisible={setEditVisible} user={user} />
      )}
    </SingleAccountCardWrapper>
  )
}

const SingleAccountCardWrapper = styled.div`
  .ant-collapse > .ant-collapse-item > .ant-collapse-header {
    padding-top: 0.3rem;
    padding-bottom: 0.3rem;
  }
  .ant-card {
    h5 {
      margin-bottom: 5px;
    }
    p {
      margin-bottom: 10px;
    }
  }

  .btn {
    font-size: 1.1rem;
    width: 100%;
    height: 2.2rem;
  }

  .btn-outline-success:hover {
    background-color: inherit !important;
    color: #28a745 !important;
  }

  .btn-outline-warning:hover {
    background-color: inherit !important;
    color: #ffc107 !important;
  }

  .btn-outline-secondary:hover {
    background-color: inherit !important;
    color: #6c757d !important;
  }

  .btn-outline-danger:hover {
    background-color: inherit !important;
    color: #dc3545 !important;
  }
`

export default SingleAccountCard
